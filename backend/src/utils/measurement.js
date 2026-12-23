const INCHES_PER_METER = 39.37007874015748;

function calculateArea(windows) {
  return windows.reduce((sum, item) => {
    const widthM = Number(item.widthInches) / INCHES_PER_METER;
    const heightM = Number(item.heightInches) / INCHES_PER_METER;
    return sum + widthM * heightM * Number(item.quantity || 1);
  }, 0);
}

module.exports = { calculateArea, INCHES_PER_METER };
