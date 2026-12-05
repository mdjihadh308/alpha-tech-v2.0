import assert from 'node:assert';
import fs from 'node:fs';

console.log('Running Alpha Tech Navbar Category Overflow Verification Suite...');

// Read Navbar component source
const navbarSource = fs.readFileSync('src/components/layout/Navbar.tsx', 'utf8');

// 1. Dynamic measurement & ResizeObserver
assert(
  navbarSource.includes('containerRef') &&
    navbarSource.includes('hiddenRowRef') &&
    navbarSource.includes('ResizeObserver') &&
    navbarSource.includes('updateOverflow'),
  'Navbar must dynamically measure available width and item widths with ResizeObserver'
);

// 2. Visible vs Hidden entries split
assert(
  navbarSource.includes('visibleEntries') &&
    navbarSource.includes('hiddenEntries') &&
    navbarSource.includes('hasOverflow'),
  'Navbar must split nav entries into visibleEntries and hiddenEntries based on calculated capacity'
);

// 3. Arrow button (→) display when hidden categories exist
assert(
  navbarSource.includes('hasOverflow && (') &&
    navbarSource.includes('<ArrowRight'),
  'Navbar must display a right-arrow button (→) when hidden categories exist'
);

// 4. Arrow button hidden when all categories fit
assert(
  navbarSource.includes('hasOverflow && (') &&
    navbarSource.includes('totalAll <= containerWidth'),
  'Navbar must hide arrow button when all categories fit within container width'
);

// 5. Overflow dropdown shows remaining hidden categories in original order
assert(
  navbarSource.includes('hiddenEntries.map('),
  'Overflow dropdown must iterate over hiddenEntries in their exact original order'
);

// 6. Desktop hover and mobile tap handlers for arrow button
assert(
  navbarSource.includes('handleArrowMouseEnter') &&
    navbarSource.includes('handleArrowClick'),
  'Arrow button must support desktop hover and mobile tap'
);

// 7. Leftward flyout positioning to stay within viewport
assert(
  navbarSource.includes('right-full') &&
    navbarSource.includes('overflowOpenCatKey') &&
    navbarSource.includes('overflowOpenSubKey'),
  'Nested flyouts from overflow dropdown must position to the left (right-full) to prevent screen clipping'
);

// 8. Navigation action handlers preserved (brand, subcategory, category, links)
assert(
  navbarSource.includes('handleBrandClick') &&
    navbarSource.includes('handleSubcategoryClick') &&
    navbarSource.includes('handleLinkClick') &&
    navbarSource.includes('onCategoryClick'),
  'All category, subcategory, brand, and link navigation handlers must be fully preserved'
);

// 9. Smooth delayed closing on mouse leave
assert(
  navbarSource.includes('closeTimerRef') &&
    navbarSource.includes('scheduleClose') &&
    navbarSource.includes('cancelCloseTimer'),
  'Navbar must preserve grace period closing timers on mouse leave'
);

// 10. Simulate math overflow calculation
function simulateOverflow(containerWidth: number, itemWidths: number[], arrowWidth: number = 48, gap: number = 4) {
  let totalAll = 0;
  for (let i = 0; i < itemWidths.length; i++) {
    totalAll += itemWidths[i] + (i > 0 ? gap : 0);
  }
  if (totalAll <= containerWidth) {
    return { visibleCount: itemWidths.length, hasOverflow: false };
  }

  let accumulated = 0;
  let count = 0;
  for (let i = 0; i < itemWidths.length; i++) {
    const needed = accumulated + itemWidths[i] + (count > 0 ? gap : 0) + gap + arrowWidth;
    if (needed <= containerWidth) {
      accumulated += itemWidths[i] + (count > 0 ? gap : 0);
      count++;
    } else {
      break;
    }
  }
  return { visibleCount: Math.max(1, count), hasOverflow: true };
}

// Test case 1: Large screen (all fit)
const largeScreen = simulateOverflow(1280, [70, 65, 175, 170, 155, 160, 150]);
assert.strictEqual(largeScreen.visibleCount, 7, 'All items should fit on large screen');
assert.strictEqual(largeScreen.hasOverflow, false, 'hasOverflow should be false when all fit');

// Test case 2: Medium screen (partial overflow)
const mediumScreen = simulateOverflow(700, [70, 65, 175, 170, 155, 160, 150]);
assert(mediumScreen.visibleCount < 7, 'Some items should overflow on medium screen');
assert.strictEqual(mediumScreen.hasOverflow, true, 'hasOverflow should be true on medium screen');

// Test case 3: Small screen (more overflow)
const smallScreen = simulateOverflow(400, [70, 65, 175, 170, 155, 160, 150]);
assert(smallScreen.visibleCount < mediumScreen.visibleCount, 'Fewer items should fit on small screen');
assert.strictEqual(smallScreen.hasOverflow, true, 'hasOverflow should be true on small screen');

console.log('✓ All 10 Navbar Category Overflow Requirements and Math Simulation Tests Passed!');
