import { api } from "../api";
import { CountUp, ErrorNote, StatusBadge, useFetch } from "./shared";
import type { Status } from "../types";

const sec = (v: number) => `${v.toFixed(1)} s`;

export function Stats() {
  const { data: s, error } = useFetch(api.stats, [], 5000);
  if (error && !s) return <ErrorNote message={error} />;
  if (!s) return <p>Cargando…</p>;
  if (s.total === 0)
    return <p className="empty">Aún no hay datos. Crea eventos desde «Simular» (demo) o con <code>python scripts/send_webhook.py</code>.</p>;
  return (
    <section aria-labelledby="t">
      <h2 id="t">Estadísticas</h2>
      <p className="lead">Calculadas en el servidor sobre los eventos guardados (<code>GET /api/stats</code>).</p>
      {error && <ErrorNote message={error} />}
      <div className="cards">
        <div className="card"><span>Total</span><strong><CountUp value={s.total} format={(n) => String(Math.round(n))} /></strong></div>
        <div className="card"><span>Entregados</span><strong><CountUp value={s.delivered_ratio} format={(n) => `${(n * 100).toFixed(1)} %`} /></strong></div>
        <div className="card"><span>Intentos promedio</span><strong><CountUp value={s.avg_attempts} format={(n) => String(Math.round(n * 100) / 100)} /></strong></div>
        <div className="card"><span>Entrega p50</span><strong><CountUp value={s.delivery_seconds.p50} format={sec} /></strong></div>
        <div className="card"><span>Entrega p95</span><strong><CountUp value={s.delivery_seconds.p95} format={sec} /></strong></div>
      </div>
      <h3>Por estado</h3>
      <div className="bar" role="img"
           aria-label={(Object.keys(s.by_status) as Status[]).map((k) => `${k}: ${s.by_status[k]}`).join(", ")}>
        {(Object.keys(s.by_status) as Status[]).map((k) =>
          s.by_status[k] > 0 && <span key={k} className={`s-${k}`} style={{ width: `${(s.by_status[k] / s.total) * 100}%` }} />)}
      </div>
      <ul className="by-status">
        {(Object.keys(s.by_status) as Status[]).map((k) => (
          <li key={k}><StatusBadge status={k} /> <strong>{s.by_status[k]}</strong></li>
        ))}
      </ul>
      <p className="note">Tiempo de entrega = entregado − recibido, calculado sobre eventos entregados.</p>
    </section>
  );
}
