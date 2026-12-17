import { Rich } from "./Rich.tsx";

/** The optional text an admin put under a page heading (Admin > Site settings > Page texts). Nothing is drawn when it is empty. */
export function Intro({ text }: { text: string }) {
  return text ? <p className="text-sm text-zinc-400"><Rich text={text} /></p> : null;
}
