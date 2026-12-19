// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// DEMO-5 (DEMO-LINKS-1): the live demo page now carries portfolio chrome with root-relative same-site links
// ("/", "/#cases", "/building.html"...). A link is fine if it stays on chaseholroyd.com; anything that could leave it is not.
const { isSiteLink } = require('../../e2e-web/siteLinks.js');

const BASE = '/hearth';

describe('DEMO-LINKS-1 isSiteLink(href, base)', () => {
  it.each(['/', '/#cases', '/building.html', '/agents.html', '/resume.html', '/#contact'])(
    'DEMO-LINKS-1a allows the root-relative same-site link %s',
    (h) => expect(isSiteLink(h, BASE)).toBe(true),
  );
  it.each(['/hearth/', '/hearth/gallery', 'https://chaseholroyd.com', 'https://chaseholroyd.com/resume.html'])(
    'DEMO-LINKS-1b allows the BASE-prefixed or full chaseholroyd.com link %s',
    (h) => expect(isSiteLink(h, BASE)).toBe(true),
  );
  it.each([
    '//evil.example',
    '//chaseholroyd.com.evil.example/x',
    'http://x',
    'http://chaseholroyd.com',
    'https://evil.example',
    'https://chaseholroyd.com.evil.example',
    'mailto:a@b.example',
    'javascript:alert(1)',
    '',
  ])('DEMO-LINKS-1c rejects the link that can leave the site: "%s"', (h) => expect(isSiteLink(h, BASE)).toBe(false));
});
