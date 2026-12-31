"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import type { SessionRecording } from "guacamole-common-js";
import { Button, Callout } from "@/components/ui";

const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

/** Plays the screen recording of a desktop or browser, as guacd wrote it. */
export function ScreenPlayer({ src }: { src: string }) {
  const room = useRef<HTMLDivElement>(null);
  const recording = useRef<SessionRecording>(null);
  const [duration, setDuration] = useState(0);
  const [position, setPosition] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    let hasLeft = false;
    let observer: ResizeObserver | undefined;
    void import("guacamole-common-js").then(({ default: Guacamole }) => {
      const element = room.current;
      if (hasLeft || !element) return;
      const opened = new Guacamole.SessionRecording(new Guacamole.StaticHTTPTunnel(src));
      recording.current = opened;
      const display = opened.getDisplay();
      /** Whole on the screen: as wide as the room and no taller than most of the window, never larger than it was. */
      const fit = () => {
        if (display.getWidth()) display.scale(Math.min(1, element.clientWidth / display.getWidth(), (window.innerHeight * 0.7) / display.getHeight()));
      };
      display.onresize = fit;
      observer = new ResizeObserver(fit);
      observer.observe(element);
      element.replaceChildren(display.getElement());
      opened.onprogress = (length) => setDuration(length);
      opened.onseek = (at) => setPosition(at);
      opened.onplay = () => setIsPlaying(true);
      opened.onpause = () => setIsPlaying(false);
      opened.onerror = () => setError("This recording cannot be played. It may have no file.");
      opened.connect();
    });
    return () => {
      hasLeft = true;
      observer?.disconnect();
      recording.current?.pause();
      recording.current?.abort();
    };
  }, [src]);

  const toggle = () => {
    const opened = recording.current;
    if (!opened) return;
    if (opened.isPlaying()) return opened.pause();
    // At the end, start again.
    if (position >= duration) opened.seek(0, () => opened.play());
    else opened.play();
  };

  return (
    <div className="space-y-2">
      {error && <Callout variant="warning">{error}</Callout>}
      <div className="flex items-center gap-3">
        <Button type="button" variant="outline" size="sm" onClick={toggle} disabled={!duration}>
          {isPlaying ? <Pause /> : <Play />}
          {isPlaying ? "Pause" : "Play"}
        </Button>
        <input
          type="range"
          aria-label="Position in the recording"
          className="min-w-0 flex-1 accent-primary"
          min={0}
          max={duration}
          value={position}
          disabled={!duration}
          onChange={(event) => recording.current?.seek(Number(event.target.value))}
        />
        <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">{`${clock(position)} / ${clock(duration)}`}</span>
      </div>
      <div ref={room} className="flex justify-center overflow-hidden rounded-md border border-border bg-black" />
    </div>
  );
}
