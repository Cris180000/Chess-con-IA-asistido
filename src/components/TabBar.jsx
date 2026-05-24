export default function TabBar({ active, onSwitch }) {
  const tabs = [
    { id: 'play',     label: '♟ Jugar' },
    { id: 'analysis', label: '📊 Análisis' },
    { id: 'puzzles',  label: '🧩 Puzzles' },
    { id: 'pgn',      label: '📂 PGN' }
  ]
  return (
    <nav className="tab-bar">
      {tabs.map(t => (
        <button
          key={t.id}
          className={`tab-btn ${active === t.id ? 'active' : ''}`}
          onClick={() => onSwitch(t.id)}
        >
          {t.label}
        </button>
      ))}
    </nav>
  )
}
