import React from 'react';
import { FormInput } from '@/components/ui/FormControls';

interface InputProps {
  label: string;
  name: string;
  value?: string | number;
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  disabled?: boolean;
  required?: boolean;
  type?: string;
  placeholder?: string;
}

export const InputField = ({
  label,
  name,
  value,
  onChange,
  disabled,
  required,
  type = 'text',
  placeholder,
}: InputProps) => (
  <FormInput
    label={label}
    name={name}
    type={type}
    value={value ?? ''}
    onChange={onChange}
    disabled={disabled}
    required={required}
    placeholder={placeholder}
    controlSize="lg"
  />
);
