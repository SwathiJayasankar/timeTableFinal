const { days } = require('../constants.js');

// Regular lab scheduling (unchanged)
function scheduleLabSession(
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
) {
  // Try each day
  for (const day of days) {
    // Try each combination
    for (const combination of lab120Combinations) {
      if (!combination) continue;

      const slotsToUse = combination.slots;
      
      const labRooms = rooms.filter(r => (r.type || '').toLowerCase().includes('lab'));
      const selectedRoom = labRooms.length > 0 ? 
        labRooms[Math.floor(Math.random() * labRooms.length)] : rooms[0];

      let hasConflict = false;
      for (const slot of slotsToUse) {
        const facultyKey = `${course.faculty}-${day}-${slot}-${semesterHalf}`;
        const roomKey = `${selectedRoom.number}-${day}-${slot}-${semesterHalf}`;
        
        if (facultySchedule[facultyKey] || roomSchedule[roomKey] || 
            branchYearSectionSchedule[key][day][slot]) {
          hasConflict = true;
          break;
        }
      }

      if (!hasConflict) {
        slotsToUse.forEach((slot, idx) => {
          timetable.push({
            day,
            timeSlot: slot,
            course: `${course.name} (${idx + 1}/${slotsToUse.length})`,
            faculty: course.faculty,
            room: selectedRoom.number,
            type: 'Lab',
            branch: course.branch,
            section: section,
            year: parseInt(course.year),
            semesterHalf: semesterHalf
          });

          facultySchedule[`${course.faculty}-${day}-${slot}-${semesterHalf}`] = true;
          roomSchedule[`${selectedRoom.number}-${day}-${slot}-${semesterHalf}`] = true;
          branchYearSectionSchedule[key][day][slot] = true;
        });

        return true; // Successfully scheduled
      }
    }
  }

  return false; // Could not schedule
}

module.exports = {
  scheduleLabSession
};