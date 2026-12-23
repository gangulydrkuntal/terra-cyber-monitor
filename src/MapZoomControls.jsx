// Map zoom buttons: zoom in, zoom out and full extent (the whole world). Works in flat and globe views.
export default function MapZoomControls({onIn, onOut, onFull}) {
  return (
    <div className="mapzoom" role="group" aria-label="Map zoom">
      <button type="button" onClick={onIn} aria-label="Zoom in" title="Zoom in">+</button>
      <button type="button" onClick={onOut} aria-label="Zoom out" title="Zoom out">−</button>
      <button type="button" onClick={onFull} aria-label="Full world view" title="Full world view">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
      </button>
    </div>
  );
}
