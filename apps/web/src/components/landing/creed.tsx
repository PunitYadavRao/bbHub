"use client";

import { type CSSProperties, Fragment, useEffect, useRef } from "react";
import { CREED } from "./content";

/** Splits text into word spans, numbered from `start` so the whole line writes in order. */
function words(text: string, start: number, className: string) {
  return text.split(" ").map((word, index) => (
    <Fragment key={`${word}-${index}`}>
      {index > 0 && " "}
      <span className={`w ${className}`} style={{ "--i": start + index } as CSSProperties}>
        {word}
      </span>
    </Fragment>
  ));
}

/**
 * The red page's two lines. When one scrolls into view its words fade up one by one, all within
 * a second. Scrolling back up past it and down again writes it once more.
 */
export function Creed() {
  const ref = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const list = ref.current;
    if (!list) return;
    // Only hide the words once this runs, so the text still shows without JavaScript.
    list.dataset.ready = "true";
    const watch = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const line = entry.target as HTMLElement;
          if (entry.isIntersecting) line.dataset.write = "on";
          // Gone below the screen again: reset, so scrolling down writes it once more.
          else if (entry.boundingClientRect.top > 0) delete line.dataset.write;
        }
      },
      { threshold: 0.5 },
    );
    for (const line of list.querySelectorAll("li")) watch.observe(line);
    return () => watch.disconnect();
  }, []);

  return (
    <ul ref={ref} className="creed">
      {CREED.map(({ lead, tail, means }, index) => {
        const leadCount = lead.split(" ").length;
        const tailCount = tail.split(" ").length;
        return (
          <li key={lead}>
            <span className="mono creed-no">0{index + 1}</span>
            <strong>
              {words(lead, 0, "lead")} {words(tail, leadCount, "tail")}
            </strong>
            <p className="means">{words(means, leadCount + tailCount, "")}</p>
          </li>
        );
      })}
    </ul>
  );
}
