import { createClient } from '@supabase/supabase-js'

const url = process.env.SUPABASE_URL
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!url || !serviceRoleKey) {
  throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY before running the seed.')
}

const superEmail = process.env.SUPER_ADMIN_EMAIL
const superPassword = process.env.SUPER_ADMIN_PASSWORD
const adminEmails = (process.env.ADMIN_EMAILS || '').split(',').map((value) => value.trim()).filter(Boolean)
const adminPasswords = (process.env.ADMIN_PASSWORDS || '').split(',').map((value) => value.trim()).filter(Boolean)
const adminPassword = process.env.ADMIN_SEED_PASSWORD

if (!superEmail || !superPassword) {
  throw new Error('Set SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD.')
}

if (adminEmails.length !== 7) {
  throw new Error('ADMIN_EMAILS must contain exactly seven comma-separated addresses.')
}

if (new Set([superEmail, ...adminEmails].map((email) => email.toLowerCase())).size !== 8) {
  throw new Error('The Super Admin and Admin email addresses must be unique.')
}

if (adminPasswords.length !== 0 && adminPasswords.length !== 7) {
  throw new Error('ADMIN_PASSWORDS must contain exactly seven comma-separated passwords.')
}

if (adminPasswords.length === 0 && !adminPassword) {
  throw new Error('Set ADMIN_SEED_PASSWORD.')
}

const supabase = createClient(url, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})

async function seedAccount(email, password, name, role, loginId) {
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { name, role, login_id: loginId },
  })

  if (error) {
    const { data: existing, error: listError } = await supabase.auth.admin.listUsers()
    if (listError) throw listError
    const match = existing.users.find((user) => user.email?.toLowerCase() === email.toLowerCase())
    if (!match) throw error

    const { error: updateError } = await supabase.auth.admin.updateUserById(match.id, {
      email_confirm: true,
      user_metadata: { name, role, login_id: loginId },
    })
    if (updateError) throw updateError

    const { error: profileError } = await supabase.from('profiles').upsert({
      id: match.id,
      name,
      full_name: name,
      role,
      is_active: true,
    })
    if (profileError) throw profileError
    return
  }

  const { error: profileError } = await supabase.from('profiles').upsert({
    id: data.user.id,
    name,
    full_name: name,
    role,
    is_active: true,
  })
  if (profileError) throw profileError
}

await seedAccount(superEmail, superPassword, 'Super Admin', 'super_admin', 'SUPER-ADMIN')
for (let index = 0; index < adminEmails.length; index += 1) {
  const adminNumber = String(index + 1).padStart(3, '0')
  await seedAccount(
    adminEmails[index],
    adminPasswords[index] || adminPassword,
    `Admin ${index + 1}`,
    'admin',
    `ADMIN-${adminNumber}`,
  )
}

console.log('Seeded 1 Super Admin and 7 Admin accounts.')
