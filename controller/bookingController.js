const pool = require('../config/database');

const generateBookingId = () => {
  const now = new Date();
  const month = now.toLocaleString('default', { month: 'short' }).toUpperCase();
  const year = now.getFullYear();
  const random = Math.random().toString(36).substring(2, 5).toUpperCase();
  
  return `BKG-${month}${year}-${random}`;
};

const formatDate = (date) => {
  const d = new Date(date);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  
  const day = d.getDate().toString().padStart(2, '0');
  const month = months[d.getMonth()];
  const year = d.getFullYear();
  
  return `${day}-${month}-${year}`;
};

const createBooking = async (req, res) => {
  const client = await pool.connect();
  
  try {
    await client.query('BEGIN');
    
    const { eventId } = req.body;
    const userId = req.user.userId;

    // Check if event exists
    const eventResult = await client.query('SELECT * FROM events WHERE id = $1', [eventId]);
    if (eventResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Event not found' });
    }

    const event = eventResult.rows[0];

    // Check if event has started
    const eventDateTime = new Date(`${event.date}T${event.time}`);
    if (eventDateTime <= new Date()) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Cannot book tickets for events that have started' });
    }

    // Check capacity
    if (event.booked_seats >= event.capacity) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Event is at full capacity' });
    }

    // Check if user already booked this event
    const existingBooking = await client.query(
      'SELECT id FROM bookings WHERE user_id = $1 AND event_id = $2',
      [userId, eventId]
    );

    if (existingBooking.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'You have already booked this event' });
    }

    // Create booking
    const bookingId = generateBookingId();
    const bookingResult = await client.query(`
      INSERT INTO bookings (booking_id, user_id, event_id, status)
      VALUES ($1, $2, $3, 'confirmed')
      RETURNING *
    `, [bookingId, userId, eventId]);

    // Update event booked_seats
    await client.query(
      'UPDATE events SET booked_seats = booked_seats + 1 WHERE id = $1',
      [eventId]
    );

    // Log the booking
    await client.query(`
      INSERT INTO booking_logs (user_id, booking_id, action, details)
      VALUES ($1, $2, 'BOOKING_CREATED', $3)
    `, [userId, bookingId, JSON.stringify({ eventId, timestamp: new Date().toISOString() })]);

    await client.query('COMMIT');

    const booking = bookingResult.rows[0];
    res.status(201).json({
      message: 'Booking created successfully',
      booking: {
        ...booking,
        event: {
          ...event,
          formatted_date: formatDate(event.date)
        }
      }
    });

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Create booking error:', error);
    res.status(500).json({ error: 'Failed to create booking' });
  } finally {
    client.release();
  }
};

const getUserBookings = async (req, res) => {
  try {
    const userId = req.user.userId;

    const result = await pool.query(`
      SELECT b.*, e.title, e.description, e.date, e.time, e.location, e.category
      FROM bookings b
      JOIN events e ON b.event_id = e.id
      WHERE b.user_id = $1
      ORDER BY b.booked_at DESC
    `, [userId]);

    const bookings = result.rows.map(booking => ({
      id: booking.id,
      booking_id: booking.booking_id,
      status: booking.status,
      booked_at: booking.booked_at,
      event: {
        id: booking.event_id,
        title: booking.title,
        description: booking.description,
        date: booking.date,
        formatted_date: formatDate(booking.date),
        time: booking.time,
        location: booking.location,
        category: booking.category
      }
    }));

    res.json({ bookings });
  } catch (error) {
    console.error('Get user bookings error:', error);
    res.status(500).json({ error: 'Failed to fetch bookings' });
  }
};

const cancelBooking = async (req, res) => {
  const client = await pool.connect();
  
  try {
    await client.query('BEGIN');
    
    const { id } = req.params;
    const userId = req.user.userId;

    // Get booking details
    const bookingResult = await client.query(`
      SELECT b.*, e.date, e.time
      FROM bookings b
      JOIN events e ON b.event_id = e.id
      WHERE b.id = $1 AND b.user_id = $2
    `, [id, userId]);

    if (bookingResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Booking not found' });
    }

    const booking = bookingResult.rows[0];

    // Check if event has started
    const eventDateTime = new Date(`${booking.date}T${booking.time}`);
    if (eventDateTime <= new Date()) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Cannot cancel booking for events that have started' });
    }

    // Cancel booking
    await client.query('DELETE FROM bookings WHERE id = $1', [id]);

    // Update event booked_seats
    await client.query(
      'UPDATE events SET booked_seats = booked_seats - 1 WHERE id = $1',
      [booking.event_id]
    );

    // Log the cancellation
    await client.query(`
      INSERT INTO booking_logs (user_id, booking_id, action, details)
      VALUES ($1, $2, 'BOOKING_CANCELLED', $3)
    `, [userId, booking.booking_id, JSON.stringify({ eventId: booking.event_id, timestamp: new Date().toISOString() })]);

    await client.query('COMMIT');

    res.json({ message: 'Booking cancelled successfully' });

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Cancel booking error:', error);
    res.status(500).json({ error: 'Failed to cancel booking' });
  } finally {
    client.release();
  }
};

const getBookingDetails = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.userId;

    const result = await pool.query(`
      SELECT b.*, e.title, e.description, e.date, e.time, e.location, e.category, u.name, u.email
      FROM bookings b
      JOIN events e ON b.event_id = e.id
      JOIN users u ON b.user_id = u.id
      WHERE b.id = $1 AND b.user_id = $2
    `, [id, userId]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    const booking = result.rows[0];
    res.json({
      id: booking.id,
      booking_id: booking.booking_id,
      status: booking.status,
      booked_at: booking.booked_at,
      user: {
        name: booking.name,
        email: booking.email
      },
      event: {
        id: booking.event_id,
        title: booking.title,
        description: booking.description,
        date: booking.date,
        formatted_date: formatDate(booking.date),
        time: booking.time,
        location: booking.location,
        category: booking.category
      }
    });
  } catch (error) {
    console.error('Get booking details error:', error);
    res.status(500).json({ error: 'Failed to fetch booking details' });
  }
};

module.exports = {
  createBooking,
  getUserBookings,
  cancelBooking,
  getBookingDetails
};