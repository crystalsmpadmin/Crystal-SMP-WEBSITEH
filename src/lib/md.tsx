import type { ReactNode } from "react";

/** A deliberately small Markdown reader for our own developer docs: headings, paragraphs, lists, tables, code, bold, `code`, links. Everything becomes React nodes, never raw HTML. */
function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\[[^\]]+\]\([^)\s]+\))/g;
  let last = 0, m: RegExpExecArray | null, i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith("`")) out.push(<code key={`${key}c${i++}`} className="rounded bg-zinc-800 px-1 text-[0.9em]">{t.slice(1, -1)}</code>);
    else if (t.startsWith("**")) out.push(<strong key={`${key}b${i++}`}>{t.slice(2, -2)}</strong>);
    else {
      const [, label, href] = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(t)!;
      const safe = /^(https?:\/\/|\/|#)/.test(href!);
      out.push(safe ? <a key={`${key}a${i++}`} href={href} className="underline">{label}</a> : <span key={`${key}a${i++}`}>{label}</span>);
    }
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const cells = (row: string) => row.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.replace(/\\\|/g, "|").trim());

export function Markdown({ source }: { source: string }) {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const nodes: ReactNode[] = [];
  let i = 0, k = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.trim()) { i++; continue; }
    const fence = /^```/.test(line);
    if (fence || /^( {4}|\t)\S/.test(line)) {   // fenced or indented code
      const buf: string[] = [];
      if (fence) { i++; while (i < lines.length && !/^```/.test(lines[i]!)) buf.push(lines[i++]!); i++; }
      else { while (i < lines.length && (/^( {4}|\t)/.test(lines[i]!) || !lines[i]!.trim())) buf.push(lines[i++]!.replace(/^( {4}|\t)/, "")); while (buf.length && !buf[buf.length - 1]!.trim()) buf.pop(); }
      nodes.push(<pre key={k++} className="overflow-x-auto rounded-lg bg-zinc-900 p-3 text-xs"><code>{buf.join("\n")}</code></pre>);
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) {
      const lvl = h[1]!.length, id = h[2]!.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const cls = lvl === 1 ? "mt-2 text-2xl font-bold" : lvl === 2 ? "mt-6 text-xl font-semibold" : "mt-4 font-semibold";
      nodes.push(lvl === 1 ? <h1 key={k++} id={id} className={cls}>{inline(h[2]!, `h${k}`)}</h1> : lvl === 2 ? <h2 key={k++} id={id} className={cls}>{inline(h[2]!, `h${k}`)}</h2> : <h3 key={k++} id={id} className={cls}>{inline(h[2]!, `h${k}`)}</h3>);
      i++; continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? "")) {
      const head = cells(line); i += 2;
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i]!)) rows.push(cells(lines[i++]!));
      nodes.push(
        <div key={k++} className="overflow-x-auto"><table className="w-full text-sm"><thead className="text-left text-zinc-400"><tr>{head.map((c, j) => <th key={j} className="py-1 pr-3">{inline(c, `th${k}${j}`)}</th>)}</tr></thead>
          <tbody>{rows.map((r, a) => <tr key={a} className="border-t border-zinc-800 align-top">{r.map((c, j) => <td key={j} className="py-1 pr-3">{inline(c, `td${k}${a}${j}`)}</td>)}</tr>)}</tbody></table></div>);
      continue;
    }
    const li = /^(\s*)([-*]|\d+\.)\s+(.*)$/.exec(line);
    if (li) {
      const ordered = /\d/.test(li[2]!);
      const items: string[] = [];
      while (i < lines.length) {
        const m = /^(\s*)([-*]|\d+\.)\s+(.*)$/.exec(lines[i]!);
        if (m) { items.push(m[3]!); i++; }
        else if (/^\s{2,}\S/.test(lines[i]!) && items.length) { items[items.length - 1] += " " + lines[i]!.trim(); i++; }
        else break;
      }
      const body = items.map((t, a) => <li key={a}>{inline(t, `li${k}${a}`)}</li>);
      nodes.push(ordered ? <ol key={k++} className="list-decimal space-y-1 pl-6">{body}</ol> : <ul key={k++} className="list-disc space-y-1 pl-6">{body}</ul>);
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i]!.trim() && !/^(#{1,4}\s|```|\s*\|)/.test(lines[i]!) && !/^\s*([-*]|\d+\.)\s+/.test(lines[i]!) && !(para.length && /^( {4}|\t)\S/.test(lines[i]!))) para.push(lines[i++]!.trim());
    if (!para.length) { para.push(lines[i++]!.trim()); }
    nodes.push(<p key={k++} className="text-zinc-300">{inline(para.join(" "), `p${k}`)}</p>);
  }
  return <div className="space-y-3 text-sm leading-relaxed">{nodes}</div>;
}
