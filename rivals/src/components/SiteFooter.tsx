/** KOBA's email addresses, the legal pages and the copyright line: the same footer on every page of the site. */
const EMAILS = [
  { address: "support@koba.games", label: "Help with your account" },
  { address: "safety@koba.games", label: "Report a safety problem" },
  { address: "biz@koba.games", label: "Business" },
  { address: "partner@koba.games", label: "Partners" },
  { address: "creator@koba.games", label: "Creators" },
  { address: "legal@koba.games", label: "Privacy and legal" },
  { address: "admin@koba.games", label: "Admin" },
];

const LEGAL = [
  { href: "/terms", label: "Terms of Service" },
  { href: "/privacy", label: "Privacy Policy" },
  { href: "/coc", label: "Code of Conduct" },
];

export function SiteFooter() {
  const year = new Date().getFullYear();
  return (
    <footer className="rv-foot">
      <div className="rv-foot__grid">
        <div className="rv-foot__brand">
          <img src="/assets/koba-wordmark.png" alt="KOBA" width={96} height={48} />
          <p>Let&apos;s Run It!</p>
        </div>
        <nav className="rv-foot__col" aria-label="Contact KOBA">
          <h2>Contact</h2>
          <ul>
            {EMAILS.map((e) => (
              <li key={e.address}>
                <a href={`mailto:${e.address}`}>{e.address}</a>
                <span>{e.label}</span>
              </li>
            ))}
          </ul>
        </nav>
        <nav className="rv-foot__col" aria-label="Legal">
          <h2>Legal</h2>
          <ul>
            {LEGAL.map((l) => <li key={l.href}><a href={l.href}>{l.label}</a></li>)}
          </ul>
          <h2 className="rv-foot__h2--gap">Business</h2>
          <ul>
            <li><a href="/business/app/">Business sign in</a></li>
          </ul>
        </nav>
      </div>
      <div className="rv-foot__bottom">
        <span>© {year} KOBA. All rights reserved.</span>
        <span>Not affiliated with Facepunch Studios or Double Eleven.</span>
      </div>
    </footer>
  );
}
