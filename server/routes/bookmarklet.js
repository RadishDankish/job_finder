const express = require('express');
const router = express.Router();

const CLIPPER_ENDPOINT = process.env.CLIPPER_ENDPOINT || 'http://localhost:5000/api/import/bookmarklet';

function buildBookmarkletCode() {
  return (
    "javascript:(function(){var d=document,f=d.createElement('form');f.method='POST';" +
    "f.action='" + CLIPPER_ENDPOINT + "';f.target='_blank';f.style.display='none';" +
    "function a(n,v){var i=d.createElement('input');i.type='hidden';i.name=n;i.value=v||'';f.appendChild(i)}" +
    "a('url',window.location.href);a('title',document.title||'');" +
    "a('text',(window.getSelection&&window.getSelection().toString())||'');" +
    "d.body.appendChild(f);f.submit()})();"
  );
}

// GET /api/bookmarklet/script
router.get('/script', (req, res) => {
  res.json({
    code: buildBookmarkletCode(),
    instructions: [
      '1. Copy the entire "code" string below (it starts with javascript:).',
      '2. In your browser, show the bookmarks bar (Ctrl+Shift+B) and right-click it → Add page / New bookmark.',
      '3. Name it "Clip to CareerOS" and paste the code string as the URL/Location field. Save.',
      '4. Open ANY job posting page (LinkedIn, Greenhouse, Lever, company careers page) and click the bookmark.',
      '5. A new tab opens with a "✅ Clipped to CareerOS!" confirmation — the job lands in your Tracker as Wishlist with parsed company, role type, skills and match score.',
    ].join(' '),
  });
});

module.exports = router;
