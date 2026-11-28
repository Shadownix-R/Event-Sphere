import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
function temporaryPassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$'
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('')
}
Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const url = Deno.env.get('SUPABASE_URL')!
    const anon = Deno.env.get('SUPABASE_ANON_KEY')!
    const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const caller = createClient(url, anon, { global: { headers: { Authorization: request.headers.get('Authorization') || '' } } })
    const { data: auth, error: authError } = await caller.auth.getUser()
    if (authError || !auth.user) throw new Error('Authentication required')
    const { data: profile, error: profileError } = await caller.from('profiles').select('role,is_active').eq('id', auth.user.id).single()
    if (profileError || profile.role !== 'super_admin' || !profile.is_active) throw new Error('Only an active Super Admin can manage Admin accounts')
    const admin = createClient(url, service, { auth: { autoRefreshToken: false, persistSession: false } })
    const body = await request.json()
    if (body.action === 'list') {
      const { data: profiles, error } = await admin.from('profiles').select('id,full_name,role,is_active').eq('role', 'admin').order('full_name')
      if (error) throw error
      const users = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 })
      if (users.error) throw users.error
      const emails = new Map(users.data.users.map((user) => [user.id, user.email]))
      return Response.json({ admins: (profiles || []).map((item) => ({ ...item, email: emails.get(item.id) || '' })) }, { headers: corsHeaders })
    }
    if (body.action === 'create') {
      const name = String(body.name || '').trim(); const email = String(body.email || '').trim().toLowerCase(); const password = String(body.password || '')
      if (!name || !email || password.length < 12) throw new Error('Name, valid email, and a password of at least 12 characters are required')
      const { count, error: countError } = await admin.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'admin')
      if (countError) throw countError
      if ((count || 0) >= 7) throw new Error('The seven Admin accounts already exist')
      const { data: created, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name, role: 'admin' } })
      if (error) throw error
      const { error: insertError } = await admin.from('profiles').insert({ id: created.user.id, name, full_name: name, role: 'admin', active: true, is_active: true })
      if (insertError) { await admin.auth.admin.deleteUser(created.user.id); throw insertError }
      return Response.json({ ok: true }, { headers: corsHeaders })
    }
    if (body.action === 'set_active') {
      if (!body.user_id || typeof body.is_active !== 'boolean') throw new Error('Admin and account status are required')
      const { data: target, error } = await admin.from('profiles').select('role').eq('id', body.user_id).single()
      if (error) throw error
      if (target.role !== 'admin') throw new Error('Only Admin accounts can be changed')
      const { error: updateError } = await admin.from('profiles').update({ is_active: body.is_active, active: body.is_active }).eq('id', body.user_id)
      if (updateError) throw updateError
      const { error: authUpdateError } = await admin.auth.admin.updateUserById(body.user_id, { ban_duration: body.is_active ? 'none' : '876000h' })
      if (authUpdateError) throw authUpdateError
      return Response.json({ ok: true }, { headers: corsHeaders })
    }
    if (body.action === 'reset_password') {
      if (!body.user_id) throw new Error('Admin account is required')
      const { data: target, error } = await admin.from('profiles').select('role').eq('id', body.user_id).single()
      if (error) throw error
      if (target.role !== 'admin') throw new Error('Only Admin passwords can be reset')
      const password = temporaryPassword()
      const { error: updateError } = await admin.auth.admin.updateUserById(body.user_id, { password })
      if (updateError) throw updateError
      return Response.json({ password }, { headers: corsHeaders })
    }
    throw new Error('Unsupported action')
  } catch (error) {
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : 'Operation failed' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  }
})
