const pool = require('../config/database');

const generateEventStatus = (eventDate) => {
  const today = new Date();
  const event = new Date(eventDate);
  
  today.setHours(0, 0, 0, 0);
  event.setHours(0, 0, 0, 0);
  
  if (event > today) return 'upcoming';
  if (event.getTime() === today.getTime()) return 'ongoing';
  return 'completed';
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

const getAllEvents = async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT id, title, description, date, time, location, capacity, booked_seats, category, created_at
      FROM events 
      ORDER BY date ASC
    `);

    const events = result.rows.map(event => ({
      ...event,
      formatted_date: formatDate(event.date),
      status: generateEventStatus(event.date),
      available_seats: event.capacity - event.booked_seats
    }));

    res.json({ events });
  } catch (error) {
    console.error('Get events error:', error);
    res.status(500).json({ error: 'Failed to fetch events' });
  }
};

const getEventById = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query('SELECT * FROM events WHERE id = $1', [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Event not found' });
    }

    const event = result.rows[0];
    res.json({
      ...event,
      formatted_date: formatDate(event.date),
      status: generateEventStatus(event.date),
      available_seats: event.capacity - event.booked_seats
    });
  } catch (error) {
    console.error('Get event error:', error);
    res.status(500).json({ error: 'Failed to fetch event' });
  }
};

const createEvent = async (req, res) => {
  try {
    const { title, description, date, time, location, capacity, category } = req.body;
    const userId = req.user.userId;

    const result = await pool.query(`
      INSERT INTO events (title, description, date, time, location, capacity, category, created_by)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *
    `, [title, description, date, time, location, capacity, category, userId]);

    const event = result.rows[0];
    res.status(201).json({
      message: 'Event created successfully',
      event: {
        ...event,
        formatted_date: formatDate(event.date),
        status: generateEventStatus(event.date),
        available_seats: event.capacity - event.booked_seats
      }
    });
  } catch (error) {
    console.error('Create event error:', error);
    res.status(500).json({ error: 'Failed to create event' });
  }
};

const updateEvent = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, description, date, time, location, capacity, category } = req.body;

    const result = await pool.query(`
      UPDATE events 
      SET title = $1, description = $2, date = $3, time = $4, location = $5, capacity = $6, category = $7, updated_at = CURRENT_TIMESTAMP
      WHERE id = $8
      RETURNING *
    `, [title, description, date, time, location, capacity, category, id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Event not found' });
    }

    const event = result.rows[0];
    res.json({
      message: 'Event updated successfully',
      event: {
        ...event,
        formatted_date: formatDate(event.date),
        status: generateEventStatus(event.date),
        available_seats: event.capacity - event.booked_seats
      }
    });
  } catch (error) {
    console.error('Update event error:', error);
    res.status(500).json({ error: 'Failed to update event' });
  }
};

const deleteEvent = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query('DELETE FROM events WHERE id = $1 RETURNING id', [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Event not found' });
    }

    res.json({ message: 'Event deleted successfully' });
  } catch (error) {
    console.error('Delete event error:', error);
    res.status(500).json({ error: 'Failed to delete event' });
  }
};

module.exports = {
  getAllEvents,
  getEventById,
  createEvent,
  updateEvent,
  deleteEvent
};