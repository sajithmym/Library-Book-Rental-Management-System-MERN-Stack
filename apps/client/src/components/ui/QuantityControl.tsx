import type { ComponentProps } from 'react';
import { uiText } from '../../config/ui.constants';
import { Input } from './Input';

type QuantityControlProps = Omit<
  ComponentProps<typeof Input>,
  'label' | 'type' | 'min' | 'max' | 'step' | 'inputMode'
> & { max: number };

export function QuantityControl(props: QuantityControlProps) {
  return (
    <Input
      {...props}
      label={uiText.fields.quantity}
      type="number"
      required
      min={1}
      step={1}
      inputMode="numeric"
    />
  );
}
