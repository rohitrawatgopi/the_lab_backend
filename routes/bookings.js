const express = require('express');
const { 
  createBooking, 
  getUserBookings, 
  cancelBooking, 
  getBookingDetails 
} = require('../controllers/bookingController');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

// All booking routes require authentication
router.use(authenticateToken);

router.post('/', createBooking);
router.get('/', getUserBookings);
router.get('/:id', getBookingDetails);
router.delete('/:id', cancelBooking);

module.exports = router;