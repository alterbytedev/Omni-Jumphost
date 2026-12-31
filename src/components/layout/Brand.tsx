"use client";

import { useAppName } from "@/components/providers/app-name-provider";
import { Link } from "@/components/ui/link";

/** The Alterbyte "A", from the logo pack. Takes the text colour, so it works on light and dark. */
const MARK =
  "M62.4 0L86.18 0L148.58 104L124.09 104L74.29 21L37.09 83L81.49 83L94.09 104L0 104Z";

/** The name in the logo's own letters. Never retype it in another font. */
const WORDMARK =
  "M62.4 0L80.52 0L142.92 104L124.26 104L71.46 16L28.26 88L82.66 88L92.26 104L0 104ZM158.92 0H174.92V104H158.92ZM208.92 10H224.92V32H252.92V48H224.92V82A6 6 0 0 0 230.92 88H252.92V104H230.92A22 22 0 0 1 208.92 82V48H192.92V32H208.92ZM290.92 32H330.92A22 22 0 0 1 352.92 54V76H284.92V82A6 6 0 0 0 290.92 88H352.92V104H290.92A22 22 0 0 1 268.92 82V54A22 22 0 0 1 290.92 32ZM284.92 60H336.92V54A6 6 0 0 0 330.92 48H290.92A6 6 0 0 0 284.92 54ZM372.92 104V54A22 22 0 0 1 394.92 32H426.92V48H394.92A6 6 0 0 0 388.92 54V104ZM440.92 0H456.92V32H502.92A22 22 0 0 1 524.92 54V82A22 22 0 0 1 502.92 104H462.92A22 22 0 0 1 440.92 82ZM456.92 48V82A6 6 0 0 0 462.92 88H502.92A6 6 0 0 0 508.92 82V54A6 6 0 0 0 502.92 48ZM534.92 32H553.58L579.92 75.90L606.26 32H624.92L564.92 132H546.26L570.59 91.45ZM650.92 10H666.92V32H694.92V48H666.92V82A6 6 0 0 0 672.92 88H694.92V104H672.92A22 22 0 0 1 650.92 82V48H634.92V32H650.92ZM732.92 32H772.92A22 22 0 0 1 794.92 54V76H726.92V82A6 6 0 0 0 732.92 88H794.92V104H732.92A22 22 0 0 1 710.92 82V54A22 22 0 0 1 732.92 32ZM726.92 60H778.92V54A6 6 0 0 0 772.92 48H732.92A6 6 0 0 0 726.92 54Z";

/** Product mark and name. Change the mark here and it changes everywhere; the name is in Site settings. */
export function Brand({ href }: { href: string }) {
  const name = useAppName();
  return (
    <Link
      href={href}
      className="inline-flex min-w-0 items-center gap-2 rounded-sm text-[0.9375rem] font-semibold tracking-tight"
    >
      {name === "Alterbyte" ? (
        <>
          <svg viewBox="0 0 794.92 132" className="h-5 w-auto shrink-0" fill="currentColor" aria-hidden="true">
            <path d={WORDMARK} fillRule="evenodd" />
          </svg>
          <span className="sr-only">{name}</span>
        </>
      ) : (
        <>
          <svg viewBox="0 0 148.58 104" className="h-3.5 w-auto shrink-0" fill="currentColor" aria-hidden="true">
            <path d={MARK} />
          </svg>
          <span className="truncate">{name}</span>
        </>
      )}
    </Link>
  );
}
