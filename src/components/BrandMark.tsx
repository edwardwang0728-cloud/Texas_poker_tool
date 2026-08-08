export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`brand-mark ${compact ? 'is-compact' : ''}`} aria-label="扑克牌标志">
      <span className="poker-card poker-card-back" aria-hidden="true"><b>K</b><i>♥</i></span>
      <span className="poker-card poker-card-front" aria-hidden="true"><b>A</b><i>♠</i></span>
    </div>
  );
}
