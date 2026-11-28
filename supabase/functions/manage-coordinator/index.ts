import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function randomPassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$'
  const limit = Math.floor(256 / alphabet.length) * alphabet.length
  const password = []
  while (password.length < 12) {
    const bytes = crypto.getRandomValues(new Uint8Array(16))
    for (const byte of bytes) {
      if (byte < limit) password.push(alphabet[byte % alphabet.length])
      if (password.length === 12) break
    }
  }
  return password.join('')
}

function loginId() {
  const bytes = crypto.getRandomValues(new Uint8Array(5))
  const suffix = Array.from(bytes).map((byte) => byte.toString(16).padStart(2, '0')).join('').slice(0, 8).toUpperCase()
  return `COORD-${suffix}`
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!

    const caller = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: request.headers.get('Authorization') ?? '' } },
    })
    const { data: userData, error: userError } = await caller.auth.getUser()
    if (userError || !userData.user) throw new Error('Authentication required')

    const { data: profile, error: profileError } = await caller
      .from('profiles')
      .select('role,is_active')
      .eq('id', userData.user.id)
      .single()
    if (profileError || !profile?.is_active || !['super_admin', 'admin'].includes(profile.role)) {
      throw new Error('Only administrators can manage coordinators')
    }

    const body = await request.json()
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    if (body.action === 'create') {
      if (!body.name?.trim()) throw new Error('Coordinator name is required')
      const generatedLoginId = loginId()
      const password = randomPassword()
      const email = `${generatedLoginId.toLowerCase()}@coordinator.local`

      const { data: authData, error: authError } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { name: body.name.trim(), role: 'coordinator', login_id: generatedLoginId },
      })
      if (authError) throw authError

      const rollbackAuth = async () => {
        await admin.auth.admin.deleteUser(authData.user.id)
      }

      const { error: profileInsertError } = await admin.from('profiles').insert({
        id: authData.user.id,
        name: body.name.trim(),
        full_name: body.name.trim(),
        role: 'coordinator',
        is_active: true,
      })
      if (profileInsertError) {
        await rollbackAuth()
        throw profileInsertError
      }

      const { error: coordinatorInsertError } = await admin.from('coordinators').insert({
        user_id: authData.user.id,
        name: body.name.trim(),
        photo_url: body.photo_url || null,
        phone: body.phone || null,
        login_id: generatedLoginId,
        is_active: true,
      })
      if (coordinatorInsertError) {
        await admin.from('profiles').delete().eq('id', authData.user.id)
        await rollbackAuth()
        throw coordinatorInsertError
      }

      return new Response(JSON.stringify({ login_id: generatedLoginId, password }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    if (body.action === 'reset_password') {
      if (!body.user_id) throw new Error('Coordinator user ID is required')
      const { data: coordinator, error: coordinatorError } = await admin
        .from('coordinators')
        .select('user_id')
        .eq('user_id', body.user_id)
        .maybeSingle()
      if (coordinatorError) throw coordinatorError
      if (!coordinator) throw new Error('Coordinator not found')

      const password = randomPassword()
      const { error } = await admin.auth.admin.updateUserById(body.user_id, { password })
      if (error) throw error
      return new Response(JSON.stringify({ password }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    if (body.action === 'set_active') {
      if (!body.user_id || typeof body.is_active !== 'boolean') {
        throw new Error('User ID and active status are required')
      }
      const { data: coordinator, error: coordinatorError } = await admin
        .from('coordinators')
        .select('user_id')
        .eq('user_id', body.user_id)
        .maybeSingle()
      if (coordinatorError) throw coordinatorError
      if (!coordinator) throw new Error('Coordinator not found')

      const { error: authError } = await admin.auth.admin.updateUserById(body.user_id, {
        ban_duration: body.is_active ? 'none' : '876000h',
      })
      if (authError) throw authError

      const { error: profileError } = await admin.from('profiles').update({ is_active: body.is_active }).eq('id', body.user_id)
      if (profileError) throw profileError

      const { error: updateError } = await admin.from('coordinators').update({ is_active: body.is_active, active: body.is_active }).eq('user_id', body.user_id)
      if (updateError) throw updateError
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    if (body.action === 'update_profile') {
      if (!body.user_id) throw new Error('Coordinator user ID is required')
      const updates = {
        name: String(body.name || '').trim(),
        phone: body.phone ? String(body.phone).trim() : null,
        photo_url: body.photo_url ? String(body.photo_url).trim() : null,
      }
      if (!updates.name) throw new Error('Coordinator name is required')
      const { data: coordinator, error: coordinatorError } = await admin.from('coordinators').update(updates).eq('user_id', body.user_id).select('id').maybeSingle()
      if (coordinatorError) throw coordinatorError
      if (!coordinator) throw new Error('Coordinator not found')
      const { error: profileError } = await admin.from('profiles').update({ name: updates.name, full_name: updates.name }).eq('id', body.user_id)
      if (profileError) throw profileError
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    throw new Error('Unsupported action')
  } catch (error) {
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : 'Operation failed' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
