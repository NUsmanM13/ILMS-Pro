'use strict';
/* Demo o'quv kontenti: pedagogika va psixologiya yo'nalishi (universitet) */
const pedagogy = require('./content/courses-pedagogy');
const psychology = require('./content/courses-psychology');
const neural = require('./content/courses-neural');
const subjects = require('./content/subjects');
const { assignments, folders, bot } = require('./content/extras');

// Tartib: elementar → adaptive → neyrotarmoq
const courses = [pedagogy[0], psychology[0], psychology[1], pedagogy[1], neural[0], neural[1]];

module.exports = { courses, subjects, assignments, folders, bot };
