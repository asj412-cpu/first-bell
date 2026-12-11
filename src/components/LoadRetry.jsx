/** Friendly "couldn't load" notice with a working Try again button. */
export default function LoadRetry({ message, onRetry, className = '' }) {
  return (
    <div className={`load-retry ${className}`.trim()} role="alert">
      <p className="form-error" style={{ margin: '0 0 10px' }}>{message || 'Couldn’t load. Try again.'}</p>
      <button type="button" className="btn" onClick={onRetry}>Try again</button>
    </div>
  )
}
