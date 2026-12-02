import type React from 'react';
// Markdown simples e seguro (sem HTML cru): títulos, listas, tabelas, negrito, links e código.
import type { ReactNode } from 'react';
import { chamar } from './api';

function inline(t: string, k: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|`[^`]+`|\*[^*\s][^*]*\*)/g;
  let ult = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(t))) {
    if (m.index > ult) out.push(t.slice(ult, m.index));
    const s = m[0];
    const key = `${k}-${i++}`;
    if (s.startsWith('**')) out.push(<b key={key}>{s.slice(2, -2)}</b>);
    else if (s.startsWith('`')) out.push(<code key={key}>{s.slice(1, -1)}</code>);
    else if (s.startsWith('[')) {
      const [, txt, url] = /\[([^\]]+)\]\(([^)]+)\)/.exec(s)!;
      out.push(
        <a key={key} href="#" onClick={(e) => (e.preventDefault(), void chamar('abrirLink', url))}>
          {txt}
        </a>,
      );
    } else out.push(<i key={key}>{s.slice(1, -1)}</i>);
    ult = m.index + s.length;
  }
  if (ult < t.length) out.push(t.slice(ult));
  return out;
}

export function Markdown({ texto }: { texto: string }): React.JSX.Element {
  const linhas = texto.replace(/\r/g, '').split('\n');
  const blocos: ReactNode[] = [];
  let i = 0;
  while (i < linhas.length) {
    const l = linhas[i];
    const k = `b${i}`;
    if (/^\s*\|/.test(l)) {
      const tab: string[][] = [];
      while (i < linhas.length && /^\s*\|/.test(linhas[i])) {
        const cel = linhas[i].trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
        if (!cel.every((c) => /^:?-{2,}:?$/.test(c))) tab.push(cel);
        i++;
      }
      blocos.push(
        <table key={k}>
          <tbody>
            {tab.map((r, ri) => (
              <tr key={ri}>{r.map((c, ci) => (ri === 0 ? <th key={ci}>{inline(c, `${k}${ri}${ci}`)}</th> : <td key={ci}>{inline(c, `${k}${ri}${ci}`)}</td>))}</tr>
            ))}
          </tbody>
        </table>,
      );
      continue;
    }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(l)) {
      const ordenada = /^\s*\d/.test(l);
      const itens: string[] = [];
      while (i < linhas.length && /^\s*([-*•]|\d+[.)])\s+/.test(linhas[i])) {
        itens.push(linhas[i].replace(/^\s*([-*•]|\d+[.)])\s+/, ''));
        i++;
      }
      const filhos = itens.map((t, j) => <li key={j}>{inline(t, `${k}${j}`)}</li>);
      blocos.push(ordenada ? <ol key={k}>{filhos}</ol> : <ul key={k}>{filhos}</ul>);
      continue;
    }
    const h = /^(#{1,4})\s+(.*)/.exec(l);
    if (h) blocos.push(<h3 key={k}>{inline(h[2], k)}</h3>);
    else if (/^-{3,}$/.test(l.trim())) blocos.push(<hr key={k} />);
    else if (l.trim()) blocos.push(<p key={k}>{inline(l, k)}</p>);
    i++;
  }
  return <div className="md">{blocos}</div>;
}
