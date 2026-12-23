// Draws assets/activity-{dark,light}[-still].svg from public GitHub data.
// Runs daily in .github/workflows/activity.yml with the built-in GITHUB_TOKEN.
import { writeFileSync } from 'node:fs';

const login = process.env.LOGIN;
const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { authorization: `bearer ${process.env.GITHUB_TOKEN}`, 'content-type': 'application/json' },
  body: JSON.stringify({
    variables: { login },
    query: `query($login:String!){user(login:$login){
      contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{date contributionCount contributionLevel weekday}}}}
      repositories(first:100,privacy:PUBLIC,isFork:false,ownerAffiliations:OWNER){nodes{languages(first:10,orderBy:{field:SIZE,direction:DESC}){edges{size node{name}}}}}}}`,
  }),
});
const json = await res.json();
if (!json.data?.user) throw new Error(`GitHub API: ${JSON.stringify(json.errors ?? json)}`);
const { contributionsCollection: { contributionCalendar: cal }, repositories } = json.data.user;

const P = 15, C = 11, X0 = 2, Y0 = 44, W = 800;
const LEVEL = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
const days = cal.weeks.flatMap((w, x) => w.contributionDays.map((d) => ({ x, y: d.weekday, l: LEVEL[d.contributionLevel] })));
const months = cal.weeks.map((w, x) => ({ x, m: w.contributionDays[0].date.slice(0, 7) })).filter((w, i, a) => i && w.m !== a[i - 1].m && w.x < 51);

const sizes = {};
for (const r of repositories.nodes) for (const { size, node } of r.languages.edges) sizes[node.name] = (sizes[node.name] ?? 0) + size;
const total = Object.values(sizes).reduce((a, b) => a + b, 0) || 1;
const langs = Object.entries(sizes).map(([n, s]) => [n, (100 * s) / total]).filter(([, p]) => p >= 1).sort((a, b) => b[1] - a[1]).slice(0, 4);

// The snake visits every active day, left to right, one cell per step.
const food = days.filter((d) => d.l).sort((a, b) => a.x - b.x || (a.x % 2 ? b.y - a.y : a.y - b.y));
const path = [{ x: -8, y: 3 }];
const walk = (tx, ty) => {
  let { x, y } = path.at(-1);
  while (x !== tx) path.push({ x: (x += Math.sign(tx - x)), y });
  while (y !== ty) path.push({ x, y: (y += Math.sign(ty - y)) });
};
for (const f of food) { walk(f.x, f.y); f.step = path.length - 1; }
walk(62, path.at(-1).y);
const N = path.length - 1, T = Math.max(12, N * 0.11), pct = (i) => `${((100 * i) / N).toFixed(2)}%`;
const corners = path.map((p, i) => ({ ...p, i })).filter((p, i) => !i || i === N || path[i - 1].x + path[i + 1].x !== 2 * p.x || path[i - 1].y + path[i + 1].y !== 2 * p.y);

const themes = {
  dark: { text: '#f0f6fc', dim: '#9198a1', cells: ['#232d30', '#2f625b', '#4c9488', '#7cc8b8', '#c9f0e4'], snake: '#ffe0a8' },
  light: { text: '#1f2328', dim: '#59636e', cells: ['#e4eae9', '#a5d3c9', '#5fa999', '#2c7d70', '#124f48'], snake: '#c07f1c' },
};
const xy = (p) => `${X0 + p.x * P}px,${Y0 + p.y * P}px`;
const fmt = new Intl.NumberFormat('en');

function draw(t, still) {
  let css = `text{font:14px -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",Helvetica,Arial,sans-serif;fill:${t.dim}}.b{fill:${t.text};font-weight:600}`;
  let snake = '';
  if (!still && food.length) {
    css += `@keyframes s{${corners.map((c) => `${pct(c.i)}{transform:translate(${xy(c)})}`).join('')}}.s{animation:s ${T.toFixed(1)}s linear infinite}`;
    food.forEach((f, i) => {
      css += `@keyframes e${i}{0%,${pct(f.step)}{fill:${t.cells[f.l]}}${pct(f.step + 0.5)},94%{fill:${t.cells[0]}}100%{fill:${t.cells[f.l]}}}.e${i}{animation:e${i} ${T.toFixed(1)}s linear infinite}`;
    });
    snake = [0, 1, 2, 3, 4].map((i) => `<rect class="s" style="animation-delay:${((i * T) / N - 0.001).toFixed(3)}s;transform:translate(-200px,0)" x="${i * 0.6}" y="${i * 0.6}" width="${C - i * 1.2}" height="${C - i * 1.2}" rx="3.5" fill="${t.snake}" opacity="${1 - i * 0.13}"/>`).reverse().join('');
  }
  const cells = days.map((d) => { const i = food.indexOf(d); return `<rect ${i >= 0 ? `class="e${i}" ` : ''}x="${X0 + d.x * P}" y="${Y0 + d.y * P}" width="${C}" height="${C}" rx="2.5" fill="${t.cells[d.l]}"/>`; }).join('');
  const label = months.map((m) => `<text x="${X0 + m.x * P}" y="${Y0 - 9}" style="font-size:12px">${new Date(`${m.m}-15`).toLocaleString('en', { month: 'short' })}</text>`).join('');
  let bar = '', key = '', bx = X0, kx = X0;
  const shown = langs.reduce((a, [, p]) => a + p, 0), by = Y0 + 7 * P + 18, tone = [3, 2, 1, 4];
  langs.forEach(([n, p], i) => {
    const w = (p / shown) * (W - 6);
    bar += `<rect x="${bx.toFixed(1)}" y="${by}" width="${Math.max(2, w - 3).toFixed(1)}" height="8" rx="3" fill="${t.cells[tone[i]]}"/>`; bx += w;
    key += `<circle cx="${kx + 5}" cy="${by + 27}" r="5" fill="${t.cells[tone[i]]}"/><text x="${kx + 16}" y="${by + 32}"><tspan class="b">${n}</tspan> ${p.toFixed(0)}%</text>`; kx += 74 + n.length * 8.5;
  });
  const H = by + 42, n = cal.totalContributions;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${n} contributions in the last year. Languages: ${langs.map(([a, p]) => `${a} ${p.toFixed(0)}%`).join(', ')}"><style>${css}</style>${label}${cells}${snake}${bar}${key}<text x="${W - 4}" y="${by + 32}" text-anchor="end"><tspan class="b">${fmt.format(n)}</tspan> contribution${n === 1 ? '' : 's'} in the last year</text></svg>`;
}
for (const [name, t] of Object.entries(themes)) {
  writeFileSync(`assets/activity-${name}.svg`, draw(t, false));
  writeFileSync(`assets/activity-${name}-still.svg`, draw(t, true));
}
console.log(`${cal.totalContributions} contributions, ${food.length} active days, ${langs.map((l) => l[0])}, loop ${T.toFixed(1)}s`);
