import { useLayoutEffect, useRef, useState } from "react";

// Safari's keyboard shrinks and pans the visual viewport without resizing the page.
// Move the controls, not the drawing surface, so the pen's coordinate system stays stable.
export function useViewport() {
  const app = useRef<HTMLDivElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const compact = () => innerWidth < 1240 || matchMedia("(any-pointer: coarse)").matches;
  const [narrow,setNarrow] = useState(compact);
  useLayoutEffect(() => {
    const root = app.current!, view = window.visualViewport;
    const measure = () => {
      setNarrow(compact());
      const h = view?.height ?? innerHeight;
      const keyboard = innerHeight - h > 100 && view?.scale === 1;
      root.classList.toggle('keyboard', keyboard);
      root.style.setProperty('--visible-top', (keyboard ? view.offsetTop : 0) + 'px');
      root.style.setProperty('--visible-bottom', (keyboard ? Math.max(0,innerHeight - view.offsetTop - h) : 0) + 'px');
      root.style.setProperty('--visible-height', (keyboard ? h : innerHeight) + 'px');
      const focused = document.activeElement;
      if (keyboard && focused instanceof HTMLElement && focused.closest('.sheet,.panel,.scanner')) {
        const box = focused.getBoundingClientRect();
        if (box.bottom > view.offsetTop + h - 10 || box.top < view.offsetTop + 10) focused.scrollIntoView({block:'nearest'});
      }
    };
    measure();
    window.addEventListener('resize',measure);
    view?.addEventListener('resize',measure);
    view?.addEventListener('scroll',measure);
    return () => {
      window.removeEventListener('resize',measure);
      view?.removeEventListener('resize',measure);
      view?.removeEventListener('scroll',measure);
    };
  },[]);
  useLayoutEffect(() => {
    const root = app.current!, bar = toolbar.current;
    if (!bar) return;
    const observer = new ResizeObserver(() => root.style.setProperty('--bar-height',bar.offsetHeight + 'px'));
    observer.observe(bar);
    return () => observer.disconnect();
  },[narrow]);
  return { app, toolbar, narrow };
}
