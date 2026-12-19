// Shown instantly when you click a menu item, while the page loads.
export default function Loading() {
  return (
    <div className="loading" aria-busy="true" aria-label="Loading">
      <div className="sk sk-title" />
      <div className="grid g4" style={{ marginBottom: 16 }}>
        {[0, 1, 2, 3].map((i) => <div key={i} className="card sk-card"><div className="sk sk-line" /><div className="sk sk-line short" /></div>)}
      </div>
      <div className="card sk-card tall">
        {[0, 1, 2, 3, 4].map((i) => <div key={i} className="sk sk-line" />)}
      </div>
    </div>
  );
}
