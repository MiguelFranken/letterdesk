// Keep the end of the scrollable log reachable as the editor grows.
export function measureComposer(element: HTMLDivElement | null) {
  const pane = element?.parentElement;
  if (!element || !pane) {
    return;
  }

  const measure = () => {
    pane.style.setProperty("--composer-height", element.offsetHeight + "px");
  };

  const observer = new ResizeObserver(measure);
  observer.observe(element);
  measure();

  return () => {
    observer.disconnect();
    pane.style.removeProperty("--composer-height");
  };
}
