import { Fragment, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, CircleDot, Clock3, MapPin, Trophy, UserRound } from 'lucide-react'
import { isSupabaseConfigured, supabase } from './lib/supabase.js'

function StatusBadge({ status }) {
  const labels = { live: 'Live', upcoming: 'Upcoming', completed: 'Final', cancelled: 'Cancelled', inactive: 'Cancelled' }
  return <span className={`status status-${status}`}><span className="status-dot" />{labels[status] || status}</span>
}

function scoreEntries(score, teams = []) {
  if (Array.isArray(score)) return score.map((value, index) => [teams[index] || `Result ${index + 1}`, value])
  if (!score || typeof score !== 'object') return []
  return Object.entries(score).filter(([key, value]) => key !== 'winner' && key !== 'note' && value !== '' && value != null).map(([key, value]) => [key === 'result' ? 'Result' : key, value])
}

function EventCard({ event }) {
  const visibleScores = scoreEntries(event.score, event.teams).slice(0, 2)
  return (
    <article className="event-card">
      <header className="event-card-header">
        <div>
          <p className="event-category">{event.category}</p>
          <h3>{event.title}</h3>
        </div>
        <StatusBadge status={event.status} />
      </header>

      {event.status === 'completed' && event.results?.length ? (
        <div className="result-block">
          {event.results.map((result) => <p key={String(result)}><Trophy size={16} />{String(result)}</p>)}
        </div>
      ) : scoreEntries(event.score, event.teams).length ? (
        <div className="scoreboard" aria-label="Current score">
          {visibleScores.map(([label, value], index) => <Fragment key={label}><div className={`score-team score-team-${index + 1}`}><span>{label}</span><strong>{String(value)}</strong></div>{index === 0 && visibleScores.length > 1 && <div className="score-divider">{event.category === 'Cricket' ? 'VS' : '–'}</div>}</Fragment>)}
        </div>
      ) : event.status === 'completed' ? (
        <div className="participant-block"><Trophy size={18} /><span>Results pending</span></div>
      ) : (
        <div className="participant-block"><Clock3 size={18} /><span>{event.status === 'live' ? 'Score pending' : 'Not started'}</span></div>
      )}

      <footer className="event-meta">
        <span><MapPin size={15} />{event.venue}</span>
        <span><Clock3 size={15} />{event.time}</span>
      </footer>
    </article>
  )
}

export default function App() {
  const [filter, setFilter] = useState('all')
  const [clock, setClock] = useState(() => new Date())
  const [events, setEvents] = useState([])
  const [publishedNotices, setPublishedNotices] = useState([])
  const [publicCoordinators, setPublicCoordinators] = useState([])
  const [loadingPublicData, setLoadingPublicData] = useState(true)
  const [publicDataError, setPublicDataError] = useState('')
  const [realtimeStatus, setRealtimeStatus] = useState('connecting')

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoadingPublicData(false)
      return
    }

    let active = true

    async function loadPublicData() {
      const [eventsResult, noticesResult, coordinatorsResult, resultsResult] = await Promise.all([
        supabase.from('events').select('id,title,category,venue,scheduled_at,status,teams,score').eq('active', true),
        supabase.from('notices').select('id,title,body,urgent,pinned,expires_at').eq('published', true).or('expires_at.is.null,expires_at.gt.now()').order('pinned', { ascending: false }).order('created_at', { ascending: false }),
        supabase.from('public_coordinators').select('name,photo_url'),
        supabase.from('event_results').select('event_id,participant_name,position,finish_time,points').order('position', { ascending: true, nullsFirst: false }).order('points', { ascending: false }),
      ])

      if (!active) return

      setLoadingPublicData(false)
      const queryErrors = [eventsResult, noticesResult, coordinatorsResult, resultsResult]
        .filter((result) => result.error)
        .map((result) => result.error.message)
      setPublicDataError(queryErrors.join(' · '))

      if (!eventsResult.error) {
        setEvents((eventsResult.data || []).map((event) => {
          const rankedResults = (resultsResult.data || [])
            .filter((result) => result.event_id === event.id)
            .sort((a, b) => (a.position ?? 999) - (b.position ?? 999))
            .map((result) => {
              const parts = []
              if (result.position != null) parts.push(`#${result.position}`)
              parts.push(result.participant_name)
              if (result.finish_time) parts.push(result.finish_time)
              if (result.points != null) parts.push(`${result.points} points`)
              return parts.join(' - ')
            })
          const teams = Array.isArray(event.teams) ? event.teams : []
          return {
            id: event.id,
            title: event.title,
            category: event.category,
            status: event.status,
            venue: event.venue || 'Venue not set',
            time: event.scheduled_at ? new Date(event.scheduled_at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Time not set',
            score: event.score,
            results: rankedResults,
            teams,
            coordinators: [],
          }
        }))
      }

      if (!noticesResult.error) {
        setPublishedNotices(noticesResult.data?.length ? noticesResult.data.map((notice) => ({
          id: notice.id,
          urgent: notice.urgent,
          title: notice.title,
          body: notice.body,
        })) : [])
      }

      setPublicCoordinators((coordinatorsResult.data || []).map((coordinator, index) => ({
        id: `${coordinator.name}-${index}`,
        name: coordinator.name,
        photoUrl: coordinator.photo_url,
      })))
    }

    loadPublicData()

    const channel = supabase.channel('public-live-scores')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'events' }, loadPublicData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_results' }, loadPublicData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notices' }, loadPublicData)
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') setRealtimeStatus('connected')
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') setRealtimeStatus('error')
        else if (status === 'CLOSED') setRealtimeStatus('closed')
      })

    return () => {
      active = false
      supabase.removeChannel(channel)
    }
  }, [])

  const visibleEvents = useMemo(() => {
    if (filter === 'all') return events
    return events.filter((event) => event.status === filter)
  }, [events, filter])

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="View scores home">
          <span className="brand-mark"><CircleDot size={21} /></span>
          <span>LIVE<span className="brand-accent">SCORE</span></span>
        </a>
        <nav className="topnav" aria-label="Primary navigation">
          <a className="active" href="#scores">View Scores</a>
          <a href="#notices">Notices</a>
        </nav>
        <Link className="login-link" to="/login">Staff login</Link>
      </header>

      <section className="hero" id="top">
        <div>
          <p className="eyebrow">Today’s programme</p>
          <h1>Live event scores</h1>
        </div>
        <div className="date-chip">
          <CalendarDays size={18} />
          <div><strong>{clock.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</strong><span>{clock.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></div>
        </div>
      </section>

      <section className="notice-strip" id="notices" aria-label="Published notices">
        {publishedNotices.map((notice) => (
          <article className={notice.urgent ? 'notice urgent' : 'notice'} key={notice.id}>
            <div className="notice-label">{notice.urgent ? 'Urgent' : 'Notice'}</div>
            <div><strong>{notice.title}</strong><p>{notice.body}</p></div>
          </article>
        ))}
      </section>

      {publicDataError && <p className="public-data-error" role="alert">Some live data could not be loaded: {publicDataError}</p>}

      <section className="scores-section" id="scores">
        <div className="section-heading">
          <div><p className="eyebrow">All programme</p><h2>Events</h2></div>
          <div className="filters" aria-label="Filter events">
            {[['all', 'All'], ['live', 'Live'], ['upcoming', 'Upcoming'], ['completed', 'Completed']].map(([value, label]) => (
              <button className={filter === value ? 'filter active' : 'filter'} key={value} onClick={() => setFilter(value)}>{label}</button>
            ))}
          </div>
        </div>
        {publicCoordinators.length > 0 && (
          <section className="coordinator-strip" aria-label="Active coordinators">
            <p className="eyebrow">Event coordinators</p>
            <div>
              {publicCoordinators.map((coordinator) => (
                <article key={coordinator.id}>
                  {coordinator.photoUrl
                    ? <img src={coordinator.photoUrl} alt="" />
                    : <span className="coordinator-avatar"><UserRound size={18} /></span>}
                  <strong>{coordinator.name}</strong>
                </article>
              ))}
            </div>
          </section>
        )}
        <div className="event-grid">
          {loadingPublicData ? (
            <p className="empty-state">Loading events...</p>
          ) : visibleEvents.length === 0 ? (
            <p className="empty-state">No events have been scheduled yet.</p>
          ) : visibleEvents.map((event) => <EventCard event={event} key={event.id} />)}
        </div>
      </section>

      <footer className="footer">
        <span>Event Sphere by Rushil13</span>
        <span aria-live="polite">
          {realtimeStatus === 'connected' ? 'Scores update in real time' : 'Live updates are reconnecting'}
        </span>
      </footer>
    </main>
  )
}
