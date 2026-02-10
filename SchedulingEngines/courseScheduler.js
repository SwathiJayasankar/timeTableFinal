const { days } = require('../constants.js');
const { scheduleLabSession } = require('./labScheduler.js');
const { findPartnerCourse } = require('../Utilities/crossBranchUtils.js');

// ENHANCED: Schedule session with cross-branch support
function scheduleSessionWithCrossBranch(
  coursesToSchedule,
  session,
  key,
  section,
  courseKey,
  branchYearSectionSchedule,
  facultySchedule,
  roomSchedule,
  courseSchedule,
  rooms,
  timetable,
  semesterHalf
) {
  const primaryCourse = coursesToSchedule[0];
  const hasPartner = coursesToSchedule.length > 1;

  // Get available days
  const availableDays = days.filter(d => !courseSchedule[courseKey].includes(d));
  if (availableDays.length === 0) return false;

  // Try each available day
  for (const day of availableDays) {
    // Try each combination
    for (const combination of session.combinations) {
      if (!combination) continue;

      const slotsToUse = combination.slots;
      
      // Select appropriate room
      const classrooms = rooms.filter(r => (r.type || '').toLowerCase().includes('class'));
      const selectedRoom = classrooms.length > 0 ? 
        classrooms[Math.floor(Math.random() * classrooms.length)] : rooms[0];

      // Check conflicts for ALL courses in the group
      let hasConflict = false;
      for (const slot of slotsToUse) {
        const roomKey = `${selectedRoom.number}-${day}-${slot}-${semesterHalf}`;
        
        // Check room availability
        if (roomSchedule[roomKey]) {
          hasConflict = true;
          break;
        }

        // Check each course's constraints
        for (const course of coursesToSchedule) {
          const facultyKey = `${course.faculty}-${day}-${slot}-${semesterHalf}`;
          if (facultySchedule[facultyKey]) {
            hasConflict = true;
            break;
          }

          const branchSection = course.section || 'ALL';
          const branchKey = `${course.branch}-${course.year}-${branchSection}`;
          if (!branchYearSectionSchedule[branchKey]) {
            branchYearSectionSchedule[branchKey] = {};
            days.forEach(d => {
              branchYearSectionSchedule[branchKey][d] = {};
            });
          }
          if (branchYearSectionSchedule[branchKey][day][slot]) {
            hasConflict = true;
            break;
          }
        }

        if (hasConflict) break;
      }

      if (!hasConflict) {
        // Schedule all slots for all courses
        slotsToUse.forEach((slot, idx) => {
          const sessionLabel = session.type === 'Tutorial' ? 
            'Tutorial' : `Lecture ${session.sessionNum}`;
          
          coursesToSchedule.forEach(course => {
            let courseName = `${course.name} - ${sessionLabel}`;
            if (slotsToUse.length > 1) {
              courseName += ` (${idx + 1}/${slotsToUse.length})`;
            }

            const branchSection = course.section || 'ALL';
            const branchKey = `${course.branch}-${course.year}-${branchSection}`;

            timetable.push({
              day,
              timeSlot: slot,
              course: courseName,
              faculty: course.faculty,
              room: selectedRoom.number,
              type: session.type,
              branch: course.branch,
              section: branchSection,
              year: parseInt(course.year),
              semesterHalf: semesterHalf,
              isShared: hasPartner,
              sharedWith: hasPartner ? coursesToSchedule.map(c => `${c.branch}-${c.section}`).join(', ') : ''
            });

            // Mark resources as busy
            facultySchedule[`${course.faculty}-${day}-${slot}-${semesterHalf}`] = true;
            branchYearSectionSchedule[branchKey][day][slot] = true;
            
            // Track scheduled day
            const trackingKey = `${branchKey}-${course.code}-${semesterHalf}`;
            if (!courseSchedule[trackingKey]) {
              courseSchedule[trackingKey] = [];
            }
            if (!courseSchedule[trackingKey].includes(day)) {
              courseSchedule[trackingKey].push(day);
            }
          });

          // Mark room as busy (once for all courses)
          roomSchedule[`${selectedRoom.number}-${day}-${slot}-${semesterHalf}`] = true;
        });

        return true; // Successfully scheduled
      }
    }
  }

  return false; // Could not find a valid slot
}

// NEW: Schedule courses with cross-branch logic
async function scheduleCoursesWithPriority(
  courses,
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
  phase
) {
  const coursesByBranchYearSection = {};
  courses.forEach(course => {
    if (!course.branch || !course.year) return;
    
    const section = course.section || 'ALL';
    const key = `${course.branch}-${course.year}-${section}`;
    
    if (!coursesByBranchYearSection[key]) {
      coursesByBranchYearSection[key] = [];
    }
    coursesByBranchYearSection[key].push(course);
  });

  console.log(`${phase} - Processing ${Object.keys(coursesByBranchYearSection).length} branch-year-section combinations`);

  Object.keys(coursesByBranchYearSection).sort().forEach(key => {
    const [branch, year, section] = key.split('-');
    const branchSectionCourses = coursesByBranchYearSection[key];
    
    console.log(`\n  ${branch} Year ${year} Section ${section}: ${branchSectionCourses.length} courses`);

    if (!branchYearSectionSchedule[key]) {
      branchYearSectionSchedule[key] = {};
      days.forEach(day => {
        branchYearSectionSchedule[key][day] = {};
      });
    }

    const labCourses = branchSectionCourses.filter(c => (c.type || '').toLowerCase().includes('lab'));
    const regularCoursesInSection = branchSectionCourses.filter(c => !(c.type || '').toLowerCase().includes('lab'));

    regularCoursesInSection.forEach(course => {
      if (assignedCourseIds.has(course._id.toString())) {
        return;
      }

      const courseKey = `${key}-${course.code}-${semesterHalf}`;
      courseSchedule[courseKey] = [];

      const partner = findPartnerCourse(course, courses, assignedCourseIds);
      const coursesToSchedule = partner ? [course, partner] : [course];

      if (partner) {
        console.log(`    🔗 Cross-scheduling: ${course.code} (${course.branch}) with ${partner.branch}`);
        assignedCourseIds.add(partner._id.toString());
        
        const partnerSection = partner.section || 'ALL';
        const partnerKey = `${partner.branch}-${partner.year}-${partnerSection}`;
        if (!branchYearSectionSchedule[partnerKey]) {
          branchYearSectionSchedule[partnerKey] = {};
          days.forEach(day => {
            branchYearSectionSchedule[partnerKey][day] = {};
          });
        }
        courseSchedule[`${partnerKey}-${partner.code}-${semesterHalf}`] = [];
      }

      assignedCourseIds.add(course._id.toString());

      const sessionsNeeded = [
        { type: 'Lecture', duration: 90, sessionNum: 1, combinations: lecture90Combinations },
        { type: 'Lecture', duration: 90, sessionNum: 2, combinations: lecture90Combinations },
        { type: 'Tutorial', duration: 60, sessionNum: 1, combinations: tutorial60Combinations }
      ];

      sessionsNeeded.forEach(session => {
        const assigned = scheduleSessionWithCrossBranch(
          coursesToSchedule,
          session,
          key,
          section,
          courseKey,
          branchYearSectionSchedule,
          facultySchedule,
          roomSchedule,
          courseSchedule,
          rooms,
          timetable,
          semesterHalf
        );
        
        if (assigned) {
          const label = partner ? 
            `${course.code} (${course.branch}+${partner.branch})` : 
            course.code;
          console.log(`    ✓ ${label} ${session.type} ${session.sessionNum || ''}`);
        } else {
          console.log(`    ✗ Failed: ${course.code} ${session.type} ${session.sessionNum || ''}`);
        }
      });
    });

    labCourses.forEach(course => {
      if (assignedCourseIds.has(course._id.toString())) {
        return;
      }

      assignedCourseIds.add(course._id.toString());

      const assigned = scheduleLabSession(
        course,
        key,
        section,
        branchYearSectionSchedule,
        facultySchedule,
        roomSchedule,
        rooms,
        timetable,
        semesterHalf,
        lab120Combinations
      );
      
      if (assigned) {
        console.log(`    ✓ ${course.code} Lab`);
      } else {
        console.log(`    ✗ Failed: ${course.code} Lab`);
      }
    });
  });
}

module.exports = {
  scheduleSessionWithCrossBranch,
  scheduleCoursesWithPriority
};