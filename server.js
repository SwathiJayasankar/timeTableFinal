const express = require('express');
const mongoose = require('mongoose');
const multer = require('multer');
const csv = require('csv-parser');
const fs = require('fs');
const path = require('path');
const bodyParser = require('body-parser');

// Import modules one by one
const slotUtilsModule = require('./Utilities/slotUtils.js');
const courseUtilsModule = require('./Utilities/courseUtils.js');
const crossBranchUtilsModule = require('./Utilities/crossBranchUtils.js');
const labSchedulerModule = require('./SchedulingEngines/labScheduler.js');
const electiveSchedulerModule = require('./SchedulingEngines/electiveScheduler.js');
const courseSchedulerModule = require('./SchedulingEngines/courseScheduler.js');
const timetableGeneratorModule = require('./SchedulingEngines/timetableGenerator.js');
const constantsModule = require('./constants.js');

// Extract functions from modules
const getSlotDuration = slotUtilsModule.getSlotDuration;
const getContinuousTimeBlocks = slotUtilsModule.getContinuousTimeBlocks;
const findSlotsForDuration = slotUtilsModule.findSlotsForDuration;

const filterValidCourses = courseUtilsModule.filterValidCourses;

const parseSharedTargets = crossBranchUtilsModule.parseSharedTargets;
const findPartnerCourse = crossBranchUtilsModule.findPartnerCourse;

const scheduleLabSession = labSchedulerModule.scheduleLabSession;

const scheduleElectiveIndividually = electiveSchedulerModule.scheduleElectiveIndividually;
const findCommonSlotForAllElectives = electiveSchedulerModule.findCommonSlotForAllElectives;
const scheduleElectivesSynchronized = electiveSchedulerModule.scheduleElectivesSynchronized;

const scheduleSessionWithCrossBranch = courseSchedulerModule.scheduleSessionWithCrossBranch;
const scheduleCoursesWithPriority = courseSchedulerModule.scheduleCoursesWithPriority;

const generateTimetableWithSemesterSplit = timetableGeneratorModule.generateTimetableWithSemesterSplit;
const generateTimetableForHalf = timetableGeneratorModule.generateTimetableForHalf;

const timeSlots = constantsModule.timeSlots;
const days = constantsModule.days;

console.log('✅ All modules loaded successfully');

const app = express();
const PORT = 3000;

// Middleware
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static('public'));
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());

// MongoDB Connection
mongoose.connect('mongodb://localhost:27017/timetable', {
  useNewUrlParser: true,
  useUnifiedTopology: true
}).then(() => console.log('MongoDB Connected'))
  .catch(err => console.log('MongoDB Error:', err));

// Schemas
const courseSchema = new mongoose.Schema({
  code: String,
  name: String,
  faculty: String,
  duration: Number,
  type: String,
  branch: String,
  section: { type: String, default: 'ALL' },
  year: Number,
  credits: { type: Number, default: 3 },
  semesterHalf: { type: String, default: '0' },
  basket: { type: Number, default: 0 },
  isElective: { type: Boolean, default: false },
  sharedWith: { type: String, default: '' }
});

const facultySchema = new mongoose.Schema({
  name: String,
  department: String,
  availability: [String]
});

const roomSchema = new mongoose.Schema({
  number: String,
  capacity: Number,
  type: String
});

const timetableSchema = new mongoose.Schema({
  day: String,
  timeSlot: String,
  course: String,
  faculty: String,
  room: String,
  type: String,
  branch: String,
  section: { type: String, default: 'ALL' },
  year: Number,
  semesterHalf: String,
  generatedAt: { type: Date, default: Date.now },
  isShared: { type: Boolean, default: false },
  sharedWith: { type: String, default: '' }
});

const Course = mongoose.model('Course', courseSchema);
const Faculty = mongoose.model('Faculty', facultySchema);
const Room = mongoose.model('Room', roomSchema);
const Timetable = mongoose.model('Timetable', timetableSchema);

// File Upload Setup
const upload = multer({ dest: 'uploads/' });

// ==================== ROUTES ====================

// Home route
app.get('/', (req, res) => {
  res.render('index');
});

// Clear database route
app.get('/clear-db', async (req, res) => {
  try {
    await Timetable.deleteMany({});
    await Course.deleteMany({});
    console.log('Database cleared');
    res.send('Database cleared');
  } catch (error) {
    console.error('Error clearing database:', error);
    res.status(500).send('Error clearing database');
  }
});

// Upload courses CSV
app.post('/upload/courses', upload.single('file'), async (req, res) => {
  try {
    const results = [];
    fs.createReadStream(req.file.path)
      .pipe(csv())
      .on('data', (data) => {
        const cleanData = {
          code: data.code ? data.code.trim() : '',
          name: data.name ? data.name.trim() : '',
          faculty: data.faculty ? data.faculty.trim() : '',
          duration: parseInt(data.duration) || 1,
          type: data.type ? data.type.trim() : 'Lecture',
          branch: data.branch ? data.branch.trim() : '',
          section: data.section ? data.section.trim() : 'ALL',
          year: parseInt(data.year) || 1,
          credits: parseInt(data.credits) || 3,
          semesterHalf: data.semesterHalf ? String(data.semesterHalf).trim() : '0',
          basket: parseInt(data.basket) || 0,
          isElective: data.isElective === '1' || data.isElective === 'true' || data.isElective === true || data.isElective === 'TRUE',
          sharedWith: data.sharedWith ? data.sharedWith.trim() : ''
        };
        results.push(cleanData);
      })
      .on('end', async () => {
        try {
          console.log('\n🧹 Clearing old data...');
          await Timetable.deleteMany({});
          await Course.deleteMany({});
          console.log('✅ Old data cleared');
          
          console.log('📝 Inserting new courses...');
          await Course.insertMany(results);
          console.log('✅ Courses inserted');
          
          fs.unlinkSync(req.file.path);
          
          console.log('\n=== Uploaded Courses Distribution ===');
          console.log(`Total courses: ${results.length}`);
          console.log(`semesterHalf='0' (Both halves): ${results.filter(c => c.semesterHalf === '0').length}`);
          console.log(`semesterHalf='1' (First half only): ${results.filter(c => c.semesterHalf === '1').length}`);
          console.log(`semesterHalf='2' (Second half only): ${results.filter(c => c.semesterHalf === '2').length}`);
          console.log(`Elective courses: ${results.filter(c => c.isElective).length}`);
          console.log(`Cross-branch courses: ${results.filter(c => c.sharedWith).length}`);
          
          const facultyCount = await Faculty.countDocuments();
          const roomsCount = await Room.countDocuments();
          
          if (facultyCount > 0 && roomsCount > 0) {
            console.log('\n⏱️  Auto-generating new timetable...');
            const timetables = await generateTimetableWithSemesterSplit(
              await Course.find(),
              await Faculty.find(),
              await Room.find()
            );
            
            await Timetable.deleteMany({});
            console.log('✅ Old timetables cleared');
            
            await Timetable.insertMany(timetables);
            console.log(`✅ New timetable generated with ${timetables.length} entries\n`);
            
            res.json({ 
              message: '✅ Courses uploaded and timetable regenerated successfully', 
              count: results.length,
              timetableEntries: timetables.length,
              firstHalf: timetables.filter(t => t.semesterHalf === 'First_Half').length,
              secondHalf: timetables.filter(t => t.semesterHalf === 'Second_Half').length
            });
          } else {
            res.json({ 
              message: '✅ Courses uploaded successfully', 
              count: results.length,
              note: '⚠️ Timetable not generated - missing faculty or rooms data'
            });
          }
        } catch (dbError) {
          console.error('Database error:', dbError);
          res.status(500).json({ error: dbError.message });
        }
      });
  } catch (error) {
    console.error('Error uploading courses:', error);
    res.status(500).json({ error: error.message });
  }
});

// Force clear database
app.get('/force-clear', async (req, res) => {
  try {
    console.log('🧹 Starting force clear...');
    
    await Timetable.collection.drop().catch(() => {});
    await Course.collection.drop().catch(() => {});
    await Faculty.collection.drop().catch(() => {});
    await Room.collection.drop().catch(() => {});
    
    console.log('✅ All collections dropped');
    
    res.send(`
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body { font-family: Arial; text-align: center; padding: 50px; background: #f0f0f0; }
          .success { color: green; font-size: 20px; margin: 20px 0; }
          .btn { padding: 15px 30px; background: #667eea; color: white; border: none; border-radius: 5px; cursor: pointer; font-size: 16px; }
          .btn:hover { background: #764ba2; }
        </style>
      </head>
      <body>
        <h1>🧹 Database Force Clear Complete</h1>
        <p class="success">✅ All collections have been dropped and recreated</p>
        <p>The database is now completely empty and ready for fresh data.</p>
        <button class="btn" onclick="window.location.href='/'">← Go Back to Upload</button>
      </body>
      </html>
    `);
  } catch (error) {
    console.error('Error:', error);
    res.status(500).send('Error: ' + error.message);
  }
});

// Upload faculty CSV
app.post('/upload/faculty', upload.single('file'), async (req, res) => {
  const results = [];
  fs.createReadStream(req.file.path)
    .pipe(csv())
    .on('data', (data) => results.push(data))
    .on('end', async () => {
      await Faculty.deleteMany({});
      await Faculty.insertMany(results);
      fs.unlinkSync(req.file.path);
      res.json({ message: 'Faculty uploaded successfully', count: results.length });
    });
});

// Upload rooms CSV
app.post('/upload/rooms', upload.single('file'), async (req, res) => {
  const results = [];
  fs.createReadStream(req.file.path)
    .pipe(csv())
    .on('data', (data) => results.push(data))
    .on('end', async () => {
      await Room.deleteMany({});
      await Room.insertMany(results);
      fs.unlinkSync(req.file.path);
      res.json({ message: 'Rooms uploaded successfully', count: results.length });
    });
});

// Generate timetable
app.post('/generate', async (req, res) => {
  try {
    const courses = await Course.find();
    const faculty = await Faculty.find();
    const rooms = await Room.find();

    if (courses.length === 0 || faculty.length === 0 || rooms.length === 0) {
      return res.json({ error: 'Please upload all required data first' });
    }

    const timetables = await generateTimetableWithSemesterSplit(courses, faculty, rooms);
    
    await Timetable.deleteMany({});
    await Timetable.insertMany(timetables);

    res.json({ 
      message: 'Timetables generated successfully', 
      entries: timetables.length,
      firstHalf: timetables.filter(t => t.semesterHalf === 'First_Half').length,
      secondHalf: timetables.filter(t => t.semesterHalf === 'Second_Half').length
    });
  } catch (error) {
    res.json({ error: error.message });
  }
});

// View timetable by branch/year/section
app.get('/view', async (req, res) => {
  try {
    const timetable = await Timetable.find().sort({ branch: 1, year: 1, section: 1, semesterHalf: 1, day: 1 });
    
    const latestEntry = await Timetable.findOne().sort({ generatedAt: -1 });
    const lastGenerated = latestEntry ? latestEntry.generatedAt : null;
    
    const groupedByBranchYearSection = {};
    
    timetable.forEach(entry => {
      const key = `${entry.branch}-${entry.year}-${entry.section || 'ALL'}-${entry.semesterHalf}`;
      if (!groupedByBranchYearSection[key]) {
        groupedByBranchYearSection[key] = {
          branch: entry.branch,
          year: entry.year,
          section: entry.section || 'ALL',
          semesterHalf: entry.semesterHalf,
          entries: []
        };
      }
      groupedByBranchYearSection[key].entries.push(entry);
    });
    
    res.render('timetable', { 
      timetable, 
      days, 
      timeSlots, 
      groupedByBranchYear: groupedByBranchYearSection,
      lastGenerated: lastGenerated
    });
  } catch (error) {
    console.error('Error in /view route:', error);
    res.render('timetable', { 
      timetable: [], 
      days, 
      timeSlots, 
      groupedByBranchYear: {},
      lastGenerated: null
    });
  }
});

// View timetable by faculty
app.get('/view-faculty', async (req, res) => {
  try {
    const timetable = await Timetable.find().sort({ faculty: 1, semesterHalf: 1, day: 1 });
    
    const facultyTimetables = {};
    
    timetable.forEach(entry => {
      if (!entry.faculty) return;
      
      const faculties = entry.faculty.split('/').map(f => f.trim());
      
      faculties.forEach(faculty => {
        if (!facultyTimetables[faculty]) {
          facultyTimetables[faculty] = {
            name: faculty,
            First_Half: [],
            Second_Half: []
          };
        }
        
        facultyTimetables[faculty][entry.semesterHalf].push(entry);
      });
    });
    
    res.render('faculty-timetable', { 
      facultyTimetables, 
      days, 
      timeSlots 
    });
  } catch (error) {
    console.error('Error in /view-faculty route:', error);
    res.render('faculty-timetable', { 
      facultyTimetables: {}, 
      days, 
      timeSlots 
    });
  }
});

// Download timetable as CSV
app.get('/download', async (req, res) => {
  const timetable = await Timetable.find().sort({ branch: 1, year: 1, section: 1, semesterHalf: 1, day: 1 });
  
  let csvContent = 'Branch,Year,Section,Semester Half,Day,Time Slot,Course,Faculty,Room,Type,Is Shared,Shared With\n';
  timetable.forEach(entry => {
    csvContent += `${entry.branch},${entry.year},${entry.section || 'ALL'},${entry.semesterHalf},${entry.day},${entry.timeSlot},${entry.course},${entry.faculty},${entry.room},${entry.type},${entry.isShared || false},${entry.sharedWith || ''}\n`;
  });

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename=timetable.csv');
  res.send(csvContent);
});

// Download faculty timetable as CSV
app.get('/download-faculty', async (req, res) => {
  const timetable = await Timetable.find().sort({ faculty: 1, semesterHalf: 1, day: 1 });
  
  let csvContent = 'Faculty,Semester Half,Day,Time Slot,Course,Branch,Year,Section,Room,Type\n';
  
  const facultyEntries = [];
  timetable.forEach(entry => {
    if (!entry.faculty) return;
    
    const faculties = entry.faculty.split('/').map(f => f.trim());
    faculties.forEach(faculty => {
      facultyEntries.push({
        faculty,
        semesterHalf: entry.semesterHalf,
        day: entry.day,
        timeSlot: entry.timeSlot,
        course: entry.course,
        branch: entry.branch,
        year: entry.year,
        section: entry.section || 'ALL',
        room: entry.room,
        type: entry.type
      });
    });
  });
  
  facultyEntries.sort((a, b) => {
    if (a.faculty !== b.faculty) return a.faculty.localeCompare(b.faculty);
    if (a.semesterHalf !== b.semesterHalf) return a.semesterHalf.localeCompare(b.semesterHalf);
    return a.day.localeCompare(b.day);
  });
  
  facultyEntries.forEach(entry => {
    csvContent += `${entry.faculty},${entry.semesterHalf},${entry.day},${entry.timeSlot},${entry.course},${entry.branch},${entry.year},${entry.section},${entry.room},${entry.type}\n`;
  });

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename=faculty-timetable.csv');
  res.send(csvContent);
});

// ==================== SERVER START ====================

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});