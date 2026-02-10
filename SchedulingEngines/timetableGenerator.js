const { findSlotsForDuration } = require('../Utilities/slotUtils.js');
const { filterValidCourses } = require('../Utilities/courseUtils.js');
const { scheduleElectivesSynchronized } = require('./electiveScheduler.js');
const { scheduleCoursesWithPriority } = require('./courseScheduler.js');

// MAIN GENERATION FUNCTION with Pre/Post Midsem Split
async function generateTimetableWithSemesterSplit(courses, faculty, rooms) {
  const allTimetables = [];
  
  console.log('\n=== Starting Timetable Generation ===');
  console.log(`Total Courses: ${courses.length}`);
  
  // Separate courses by semester half
  const firstHalfOnlyCourses = courses.filter(c => String(c.semesterHalf) === '1');
  const secondHalfOnlyCourses = courses.filter(c => String(c.semesterHalf) === '2');
  const bothHalvesCourses = courses.filter(c => String(c.semesterHalf) === '0');
  
  console.log(`First Half Only: ${firstHalfOnlyCourses.length}`);
  console.log(`Second Half Only: ${secondHalfOnlyCourses.length}`);
  console.log(`Both Halves: ${bothHalvesCourses.length}`);
  
  // Generate First Half timetable
  const firstHalfCourses = [...bothHalvesCourses, ...firstHalfOnlyCourses];
  console.log(`\nGenerating First Half with ${firstHalfCourses.length} courses`);
  const firstHalfTimetable = await generateTimetableForHalf(firstHalfCourses, faculty, rooms, 'First_Half');
  allTimetables.push(...firstHalfTimetable);
  
  // Generate Second Half timetable
  const secondHalfCourses = [...bothHalvesCourses, ...secondHalfOnlyCourses];
  console.log(`\nGenerating Second Half with ${secondHalfCourses.length} courses`);
  const secondHalfTimetable = await generateTimetableForHalf(secondHalfCourses, faculty, rooms, 'Second_Half');
  allTimetables.push(...secondHalfTimetable);
  
  console.log(`\n=== Generation Complete ===`);
  console.log(`First Half: ${firstHalfTimetable.length} entries`);
  console.log(`Second Half: ${secondHalfTimetable.length} entries`);
  console.log(`Total: ${allTimetables.length} entries`);
  
  return allTimetables;
}

// ENHANCED: Generate timetable for one semester half with elective priority and cross-branch scheduling
async function generateTimetableForHalf(courses, faculty, rooms, semesterHalf) {
  const timetable = [];
  const facultySchedule = {};
  const roomSchedule = {};
  const branchYearSectionSchedule = {};
  const courseSchedule = {};
  const assignedCourseIds = new Set();

  // Filter out 'ALL' sections when specific sections exist
  const validCourses = filterValidCourses(courses);

  // Separate electives and regular courses
  const electiveCourses = validCourses.filter(c => c.isElective);
  const regularCourses = validCourses.filter(c => !c.isElective);

  console.log(`\n${semesterHalf} - Electives: ${electiveCourses.length}, Regular: ${regularCourses.length}`);

  // Get slot combinations
  const lecture90Combinations = findSlotsForDuration(90);
  const tutorial60Combinations = findSlotsForDuration(60);
  const lab120Combinations = findSlotsForDuration(120);

  // PHASE 1: Schedule ALL ELECTIVES in synchronized time slots (ALL YEAR'S ELECTIVES AT SAME TIME)
  console.log('\n=== PHASE 1: Scheduling Electives (Synchronized) ===');
  await scheduleElectivesSynchronized(
    electiveCourses,
    branchYearSectionSchedule,
    courseSchedule,
    assignedCourseIds,
    facultySchedule,
    roomSchedule,
    rooms,
    timetable,
    semesterHalf,
    lecture90Combinations,
    tutorial60Combinations
  );

  // PHASE 2: Schedule REGULAR courses (with cross-branch support)
  console.log('\n=== PHASE 2: Scheduling Regular Courses ===');
  await scheduleCoursesWithPriority(
    regularCourses,
    branchYearSectionSchedule,
    courseSchedule,
    assignedCourseIds,
    facultySchedule,
    roomSchedule,
    rooms,
    timetable,
    semesterHalf,
    lecture90Combinations,
    tutorial60Combinations,
    lab120Combinations,
    'REGULAR'
  );

  return timetable;
}

module.exports = {
  generateTimetableWithSemesterSplit,
  generateTimetableForHalf
};