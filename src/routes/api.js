const express = require('express');
const db = require('../controllers/dbController');

const router = express.Router();

router.post('/connect', db.connect);
router.post('/disconnect', db.disconnect);
router.get('/tables', db.requireSession, db.getTables);
router.get('/columns', db.requireSession, db.getColumns);
router.post('/query', db.requireSession, db.executeQuery);
router.post('/cancel', db.requireSession, db.cancelQuery);

module.exports = router;
