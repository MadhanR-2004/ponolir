/** The mark of a box that must be filled in. Screen readers hear it from the box itself. */
export const Star = () => (
  <span className="star" aria-hidden="true">
    {' *'}
  </span>
);

/** Explains the mark. Hidden by the styles when nothing in the form has one. */
export const StarNote = () => (
  <p className="star-note">
    Fields with <b>*</b> are required
  </p>
);
