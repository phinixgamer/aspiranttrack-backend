import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import connectDB from './db.js';
import authRoutes from './routes/auth.js';
import syllabusRoutes from './routes/syllabus.js';
import mockRoutes from './routes/mocks.js';
import todoRoutes from './routes/todos.js';


dotenv.config();

// Initialize the Express app
const app = express();

// Connect to MongoDB
connectDB();

// Middleware
app.use(express.json());
app.use(cors()); 

// Routes
app.use('/auth', authRoutes);    
app.use('/',syllabusRoutes);   
app.use('/',mockRoutes);
app.use("/", todoRoutes);

// Basic test route
app.get('/', (req, res) => {
  res.send('Exam Tracker API is running...');
});


const PORT = process.env.PORT || 5000;

// Start the server
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});