import { rupees } from '@/lib/format';

interface Props {
  price: number | null;
  before?: number | null;
  percent?: number | null;
  from?: boolean;
}

export function Price({ price, before, percent, from }: Props) {
  if (percent && before)
    return (
      <div className="price">
        <span className="now">
          <span className="hidden-text">Offer price </span>
          {from && 'From '}
          {rupees(price)}
        </span>
        <s>
          <span className="hidden-text">Price before </span>
          {rupees(before)}
        </s>
      </div>
    );
  return (
    <div className="price">
      <span>
        {from && price !== null && 'From '}
        {rupees(price)}
      </span>
    </div>
  );
}
