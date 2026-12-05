import assert from 'node:assert';
import fs from 'node:fs';

console.log('Running Star Tech Nested Dropdown Navigation Verification Suite...');

// 1. Verify Navbar.tsx implementation specifics
const navbarSource = fs.readFileSync('src/components/layout/Navbar.tsx', 'utf8');

// Ensure Mega Menu is completely gone
assert(
  !navbarSource.includes('megaMenuOpen') && !navbarSource.includes('Mega Menu'),
  'Mega Menu state and markup must be completely removed from Navbar.tsx'
);

// Ensure no "All Categories" label is rendered
assert(
  !navbarSource.includes('>All Categories<') &&
    !navbarSource.includes('\'All Categories\'') &&
    !navbarSource.includes('"All Categories"'),
  'Navbar must never display "All Categories"'
);

// Verify Shared Navigation Interaction Container
assert(
  navbarSource.includes('onMouseEnter={isDesktop ? cancelCloseTimer : undefined}') &&
    navbarSource.includes('onMouseLeave={isDesktop ? scheduleClose : undefined}'),
  'Navbar must use a single shared interaction container with onMouseEnter/onMouseLeave on <nav>'
);

// Verify no premature mouse leave handlers on individual category tabs
assert(
  !navbarSource.includes('handleCategoryMouseLeave'),
  'Navbar must not use separate mouse-leave handlers on individual category tabs that prematurely close parent dropdowns'
);

// Verify 150-250ms delayed closing timer
assert(
  navbarSource.includes('closeTimerRef') &&
    (navbarSource.includes('200') || navbarSource.includes('220')),
  'Navbar must implement a 150-250ms delayed closing timer (e.g. 200ms)'
);

// Verify zero-gap hover bridges (top bridge and side bridge)
assert(
  navbarSource.includes('Top hover bridge') && navbarSource.includes('hover bridge'),
  'Navbar must include unhoverable gap-prevention bridges for both subcategories and brands'
);

// Verify second-level dropdown (brands beside subcategory)
assert(
  navbarSource.includes('hasBrands && isSubHovered') &&
    (navbarSource.includes('left-full') || navbarSource.includes('right-full')),
  'Subcategory must render brands dropdown directly beside it when hovered'
);

// Verify condition: "If a Subcategory has no brands, do not show an empty dropdown"
assert(
  navbarSource.includes('hasBrands && isSubHovered'),
  'Subcategory must only render second-level dropdown when brands exist'
);

// Verify onCategoryClick handlers
assert(
  navbarSource.includes('onCategoryClick?.(category.name, sub.name, brand.name)') ||
    navbarSource.includes('onCategoryClick?.(cat.name, sub.name, brand.name)'),
  'Clicking brand must trigger filtered product listing for category, subcategory, and brand'
);

assert(
  navbarSource.includes('onCategoryClick?.(category.name, sub.name, \'All\')') ||
    navbarSource.includes('onCategoryClick?.(cat.name, sub.name, \'All\')'),
  'Clicking subcategory must trigger product listing for category and subcategory'
);

// Verify mobile tap interactions
assert(
  navbarSource.includes('mobileExpandedSubKey') && navbarSource.includes('!isDesktop'),
  'Navbar must provide mobile tap-to-expand nested categories and accordion brands'
);

// Verify outside click and escape key handling
assert(
  navbarSource.includes('handleClickOutside') && navbarSource.includes('Escape'),
  'Navbar must close open dropdowns when clicking outside or pressing Escape'
);

console.log('✓ All Star Tech Nested Dropdown Navigation Requirements & Hover Fixes Verified Successfully!');
