// Filter out 'ALL' sections when specific sections exist
function filterValidCourses(courses) {
  const branchYearMap = {};
  
  courses.forEach(course => {
    const key = `${course.branch}-${course.year}`;
    if (!branchYearMap[key]) {
      branchYearMap[key] = { hasSpecific: false, courses: [] };
    }
    
    const section = course.section || 'ALL';
    if (section !== 'ALL') {
      branchYearMap[key].hasSpecific = true;
    }
    branchYearMap[key].courses.push(course);
  });
  
  const validCourses = [];
  Object.values(branchYearMap).forEach(group => {
    if (group.hasSpecific) {
      validCourses.push(...group.courses.filter(c => (c.section || 'ALL') !== 'ALL'));
    } else {
      validCourses.push(...group.courses);
    }
  });
  
  return validCourses;
}

module.exports = {
  filterValidCourses
};