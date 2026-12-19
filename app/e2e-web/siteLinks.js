// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// DEMO-5 (DEMO-LINKS-1): a link on the hosted demo page is fine when it stays on chaseholroyd.com: under the demo's own base,
// a root-relative path on the same site (the portfolio chrome: "/", "/#cases", "/building.html"), or a full https
// chaseholroyd.com address. Protocol-relative ("//host"), other schemes (mailto:, javascript:, http:) and look-alike hosts are not.
function isSiteLink(href, base) {
  if (typeof href !== 'string' || href === '') return false;
  if (href.startsWith('//')) return false;
  if (href.startsWith('/')) return true;
  if (base && href.startsWith(base)) return true;
  return /^https:\/\/chaseholroyd\.com(?:[/?#]|$)/.test(href);
}
module.exports = { isSiteLink };
