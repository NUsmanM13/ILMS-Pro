'use strict';
/** Eski (Django) manzillardan yangilariga doimiy yo'naltirish — eski havolalar buzilmaydi */
const express = require('express');
const router = express.Router();

const map = [
  [/^\/elementar\/lessons\/?$/, '/learn/elementar'],
  [/^\/elementar\/element\/(\d+)\/?$/, '/learn/elementar/element/$1'],
  [/^\/adaptive\/?$/, '/learn/adaptive'],
  [/^\/adaptive\/element\/(\d+)\/?$/, '/learn/adaptive/element/$1'],
  [/^\/neural\/?$/, '/learn/neural'],
  [/^\/neural\/element\/(\d+)\/?$/, '/learn/neural/element/$1'],
  [/^\/drive\/folder\/(\d+)\/$/, '/drive/folder/$1'],
  [/^\/accounts\/login\/?$/, '/login'],
  [/^\/certificate\/$/, '/certificate'],
  [/^\/dashboard\/$/, '/dashboard'],
  [/^\/quiz\/$/, '/quiz'],
  [/^\/practical\/$/, '/practical'],
  [/^\/practical\/(\d+)\/$/, '/practical/$1'],
  [/^\/drive\/$/, '/drive'],
];

router.use((req, res, next) => {
  if (req.method !== 'GET') return next();
  for (const [re, to] of map) {
    const m = req.path.match(re);
    if (m) return res.redirect(301, to.replace('$1', m[1] || ''));
  }
  next();
});

module.exports = router;
