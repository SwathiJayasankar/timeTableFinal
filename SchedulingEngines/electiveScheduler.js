const { days } = require('../constants.js');

// Individual elective scheduling fallback
async function scheduleElectiveIndividually(
  elective, branchKey, section, session, preferredSlots,
  branchYearSectionSchedule, facultySchedule, roomSchedule,
  rooms, timetable, semesterHalf, courseSchedule, assignedCourseIds
) {
  const classrooms = rooms.filter(r => (r.type || '').toLowerCase().includes('class'));
  const roomsToCheck = classrooms.length > 0 ? classrooms : rooms;
  
  // Try all possible slot combinations
  for (const combination of session.combinations) {
    const slotsToUse = combination.slots;
    
    for (const day of days) {
      for (const room of roomsToCheck) {
        let canSchedule = true;
        
        // Check student availability
        for (const slot of slotsToUse) {
          if (branchYearSectionSchedule[branchKey][day][slot]) {
            canSchedule = false;
            break;
          }
        }
        
        if (!canSchedule) continue;
        
        // Check faculty availability
        for (const slot of slotsToUse) {
          const facultyKey = `${elective.faculty}-${day}-${slot}-${semesterHalf}`;
          if (facultySchedule[facultyKey]) {
            canSchedule = false;
            break;
          }
        }
        
        if (!canSchedule) continue;
        
        // Check room availability
        for (const slot of slotsToUse) {
          const roomKey = `${room.number}-${day}-${slot}-${semesterHalf}`;
          if (roomSchedule[roomKey]) {
            canSchedule = false;
            break;
          }
        }
        
        if (canSchedule) {
          // Schedule it!
          const courseKey = `${branchKey}-${elective.code}-${semesterHalf}`;
          if (!courseSchedule[courseKey]) {
            courseSchedule[courseKey] = [];
          }
          if (!courseSchedule[courseKey].includes(day)) {
            courseSchedule[courseKey].push(day);
          }
          
          slotsToUse.forEach((slot, idx) => {
            const sessionLabel = session.type === 'Tutorial' ? 
              'Tutorial' : `Lecture ${session.sessionNum}`;
            
            let courseName = `${elective.name} - ${sessionLabel}`;
            if (slotsToUse.length > 1) {
              courseName += ` (${idx + 1}/${slotsToUse.length})`;
            }

            timetable.push({
              day,
              timeSlot: slot,
              course: courseName,
              faculty: elective.faculty,
              room: room.number,
              type: session.type,
              branch: elective.branch,
              section: section,
              year: parseInt(elective.year),
              semesterHalf: semesterHalf,
              isShared: false,
              sharedWith: ''
            });

            facultySchedule[`${elective.faculty}-${day}-${slot}-${semesterHalf}`] = true;
            roomSchedule[`${room.number}-${day}-${slot}-${semesterHalf}`] = true;
            branchYearSectionSchedule[branchKey][day][slot] = true;
          });

          assignedCourseIds.add(elective._id.toString());
          return true;
        }
      }
    }
  }
  
  return false;
}

// Find ONE slot that works for ALL electives of a year
function findCommonSlotForAllElectives(
  courses,
  session,
  affectedKeys,
  branchYearSectionSchedule,
  facultySchedule,
  roomSchedule,
  courseSchedule,
  semesterHalf
) {
  // Try each day
  for (const day of days) {
    // Try each combination
    for (const combination of session.combinations) {
      if (!combination) continue;

      const slotsToUse = combination.slots;
      let isValidSlot = true;

      // Check if this slot works for ALL courses
      for (const course of courses) {
        const section = course.section || 'ALL';
        const key = `${course.branch}-${course.year}-${section}`;
        const courseKey = `${key}-${course.code}-${semesterHalf}`;

        // Check if course already scheduled on this day
        if (courseSchedule[courseKey] && courseSchedule[courseKey].includes(day)) {
          isValidSlot = false;
          break;
        }

        // Check all slots for conflicts
        for (const slot of slotsToUse) {
          // Check faculty availability
          const facultyKey = `${course.faculty}-${day}-${slot}-${semesterHalf}`;
          if (facultySchedule[facultyKey]) {
            isValidSlot = false;
            break;
          }

          // Check student schedule (branch-year-section availability)
          if (branchYearSectionSchedule[key] && branchYearSectionSchedule[key][day] && branchYearSectionSchedule[key][day][slot]) {
            isValidSlot = false;
            break;
          }
        }

        if (!isValidSlot) break;
      }

      if (isValidSlot) {
        return { day, slots: slotsToUse };
      }
    }
  }

  return null;
}

// Schedule synchronized electives across all branches for same year
async function scheduleElectivesSynchronized(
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
) {
  if (electiveCourses.length === 0) {
    console.log('No electives to schedule');
    return;
  }

  // Group electives by YEAR ONLY (cross-branch)
  const electivesByYear = {};
  electiveCourses.forEach(course => {
    const year = course.year;
    if (!electivesByYear[year]) {
      electivesByYear[year] = [];
    }
    electivesByYear[year].push(course);
  });

  console.log(`\nGrouping electives by year (cross-branch):`);
  Object.keys(electivesByYear).forEach(year => {
    const electives = electivesByYear[year];
    const branches = [...new Set(electives.map(e => e.branch))];
    console.log(`  Year ${year}: ${electives.length} electives across branches: ${branches.join(', ')}`);
  });

  // Schedule each year's electives together
  for (const [year, yearElectives] of Object.entries(electivesByYear)) {
    console.log(`\n  === Scheduling Year ${year} Electives (ALL ${yearElectives.length} courses at SAME TIME) ===`);

    const sessionsNeeded = [
      { type: 'Lecture', sessionNum: 1, combinations: lecture90Combinations },
      { type: 'Lecture', sessionNum: 2, combinations: lecture90Combinations },
      { type: 'Tutorial', sessionNum: 1, combinations: tutorial60Combinations }
    ];

    // Schedule each session type (ALL year electives at SAME TIME, DIFFERENT ROOMS)
    for (const session of sessionsNeeded) {
      let scheduled = false;
      let attempts = 0;
      const maxAttempts = 3000;

      while (!scheduled && attempts < maxAttempts) {
        const day = days[Math.floor(Math.random() * days.length)];
        const combination = session.combinations[Math.floor(Math.random() * session.combinations.length)];
        
        if (!combination) {
          attempts++;
          continue;
        }

        const slotsToUse = combination.slots;
        const assignments = [];
        const usedRooms = new Set();
        let allCanBeScheduled = true;

        // Check if we can schedule ALL year electives at this time
        for (const elective of yearElectives) {
          // Skip already scheduled electives
          if (assignedCourseIds.has(elective._id.toString())) {
            continue;
          }

          const section = elective.section || 'ALL';
          const branchKey = `${elective.branch}-${elective.year}-${section}`;

          // Initialize if needed
          if (!branchYearSectionSchedule[branchKey]) {
            branchYearSectionSchedule[branchKey] = {};
            days.forEach(d => {
              branchYearSectionSchedule[branchKey][d] = {};
            });
          }

          // Check if already scheduled on this day
          const courseKey = `${branchKey}-${elective.code}-${semesterHalf}`;
          if (courseSchedule[courseKey] && courseSchedule[courseKey].includes(day)) {
            allCanBeScheduled = false;
            break;
          }

          // Check if student schedule is free
          let studentScheduleFree = true;
          for (const slot of slotsToUse) {
            if (branchYearSectionSchedule[branchKey][day][slot]) {
              studentScheduleFree = false;
              break;
            }
          }

          if (!studentScheduleFree) {
            allCanBeScheduled = false;
            break;
          }

          // Check if faculty is free
          let facultyFree = true;
          for (const slot of slotsToUse) {
            const facultyKey = `${elective.faculty}-${day}-${slot}-${semesterHalf}`;
            if (facultySchedule[facultyKey]) {
              facultyFree = false;
              break;
            }
          }

          if (!facultyFree) {
            allCanBeScheduled = false;
            break;
          }

          // Find a room for this elective
          const classrooms = rooms.filter(r => (r.type || '').toLowerCase().includes('class'));
          const roomsToCheck = classrooms.length > 0 ? classrooms : rooms;
          
          let foundRoom = null;
          for (const room of roomsToCheck) {
            // Must be different from other electives in this slot
            if (usedRooms.has(room.number)) continue;

            // Check room availability
            let roomAvailable = true;
            for (const slot of slotsToUse) {
              const roomKey = `${room.number}-${day}-${slot}-${semesterHalf}`;
              if (roomSchedule[roomKey]) {
                roomAvailable = false;
                break;
              }
            }

            if (roomAvailable) {
              foundRoom = room;
              usedRooms.add(room.number);
              break;
            }
          }

          if (!foundRoom) {
            allCanBeScheduled = false;
            break;
          }

          assignments.push({
            elective: elective,
            room: foundRoom,
            branchKey: branchKey,
            section: section
          });
        }

        // If ALL electives can be scheduled, schedule them all at SAME TIME!
        // Count how many electives still need scheduling
        const unscheduledCount = yearElectives.filter(e => !assignedCourseIds.has(e._id.toString())).length;
        if (allCanBeScheduled && assignments.length === unscheduledCount) {
          assignments.forEach(({ elective, room, branchKey, section }) => {
            const courseKey = `${branchKey}-${elective.code}-${semesterHalf}`;
            
            if (!courseSchedule[courseKey]) {
              courseSchedule[courseKey] = [];
            }
            if (!courseSchedule[courseKey].includes(day)) {
              courseSchedule[courseKey].push(day);
            }
            
            slotsToUse.forEach((slot, idx) => {
              const sessionLabel = session.type === 'Tutorial' ? 
                'Tutorial' : `Lecture ${session.sessionNum}`;
              
              let courseName = `${elective.name} - ${sessionLabel}`;
              if (slotsToUse.length > 1) {
                courseName += ` (${idx + 1}/${slotsToUse.length})`;
              }

              timetable.push({
                day,
                timeSlot: slot,
                course: courseName,
                faculty: elective.faculty,
                room: room.number,
                type: session.type,
                branch: elective.branch,
                section: section,
                year: parseInt(elective.year),
                semesterHalf: semesterHalf,
                isShared: true,
                sharedWith: `Year ${year} Cross-Branch Elective`
              });

              // Mark resources as busy
              facultySchedule[`${elective.faculty}-${day}-${slot}-${semesterHalf}`] = true;
              roomSchedule[`${room.number}-${day}-${slot}-${semesterHalf}`] = true;
              branchYearSectionSchedule[branchKey][day][slot] = true;
            });

            assignedCourseIds.add(elective._id.toString());
          });

          // Log success with detailed room assignments
          console.log(`\n    ✓ ${session.type} ${session.sessionNum || ''} on ${day} (${slotsToUse[0]}):`);
          assignments.forEach(a => {
            console.log(`      - ${a.elective.code} (${a.elective.branch}): Room ${a.room.number} [Faculty: ${a.elective.faculty}]`);
          });
          console.log(`      🎯 ALL ${assignments.length} ELECTIVES AT SAME TIME - Students can choose!`);
          
          scheduled = true;
        }

        attempts++;
      }

      if (!scheduled) {
        console.log(`\n    ✗✗✗ FAILED: ${session.type} ${session.sessionNum || ''} after ${maxAttempts} attempts`);
        console.log(`    Required: ${yearElectives.length} different rooms, all faculty available, all students free`);
        console.log(`    Attempting fallback scheduling...`);
        
        // Fallback: Schedule individually
        for (const elective of yearElectives) {
          if (!assignedCourseIds.has(elective._id.toString())) {
            const section = elective.section || 'ALL';
            const branchKey = `${elective.branch}-${elective.year}-${section}`;
            
            const success = await scheduleElectiveIndividually(
              elective, branchKey, section, session, slotsToUse,
              branchYearSectionSchedule, facultySchedule, roomSchedule,
              rooms, timetable, semesterHalf, courseSchedule, assignedCourseIds
            );
            
            if (success) {
              console.log(`      ↳ ${elective.code} (${elective.branch}) scheduled individually`);
            } else {
              console.log(`      ✗ ${elective.code} (${elective.branch}) could not be scheduled`);
            }
          }
        }
      }
    }
  }

  // Final Summary
  const totalElectives = electiveCourses.length;
  const scheduledElectives = [...assignedCourseIds].filter(id => {
    return electiveCourses.some(e => e._id.toString() === id);
  }).length;
  const successRate = Math.round(scheduledElectives/totalElectives*100);
  
  console.log(`\n  ========================================`);
  console.log(`  📊 ELECTIVES SUMMARY:`);
  console.log(`     Scheduled: ${scheduledElectives}/${totalElectives} (${successRate}%)`);
  
  if (successRate === 100) {
    console.log(`     ✅ SUCCESS! All electives scheduled!`);
  } else {
    console.log(`     ⚠️  ${totalElectives - scheduledElectives} electives failed`);
    console.log(`     💡 Consider: More rooms, different time slots, or fewer conflicts`);
  }
  console.log(`  ========================================\n`);
}

module.exports = {
  scheduleElectiveIndividually,
  findCommonSlotForAllElectives,
  scheduleElectivesSynchronized
};