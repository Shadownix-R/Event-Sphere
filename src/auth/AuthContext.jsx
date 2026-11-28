import { createContext, useContext, useEffect, useState } from 'react'
import { isSupabaseConfigured, supabase } from '../lib/supabase.js'

const VALID_ROLES = new Set(['super_admin', 'admin', 'coordinator', 'public'])
const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)

  async function loadProfile(authSession) {
    if (!authSession?.user) {
      setSession(null)
      setProfile(null)
      setLoading(false)
      return
    }

    setSession(authSession)
    const { data, error } = await supabase
      .from('profiles')
      .select('id,full_name,role,is_active')
      .eq('id', authSession.user.id)
      .maybeSingle()

    if (error || !data || data.is_active !== true || !VALID_ROLES.has(data.role) || data.role === 'public') {
      await supabase.auth.signOut()
      setSession(null)
      setProfile(null)
      setLoading(false)
      return
    }

    setProfile(data)
    setLoading(false)
  }

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false)
      return undefined
    }

    supabase.auth.getSession().then(({ data }) => loadProfile(data.session))

    const { data: listener } = supabase.auth.onAuthStateChange((_event, authSession) => {
      setLoading(true)
      loadProfile(authSession)
    })

    return () => listener.subscription.unsubscribe()
  }, [])

  async function signIn(identifier, password) {
    const value = identifier.trim()
    let email = value

    if (!value.includes('@')) {
      const { data, error: resolverError } = await supabase.functions.invoke('resolve-login', {
        body: { identifier: value },
      })
      if (resolverError) throw resolverError
      if (!data?.email) throw new Error('Login ID was not found')
      email = data.email
    }

    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error

    await loadProfile(data.session)
    return data.session
  }

  async function signOut() {
    await supabase.auth.signOut()
    setSession(null)
    setProfile(null)
  }

  const value = {
    session,
    profile,
    user: session?.user || null,
    role: profile?.role || null,
    loading,
    signIn,
    signOut,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}

export { VALID_ROLES }
