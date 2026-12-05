import React, { forwardRef } from 'react';
import { ChevronDown } from 'lucide-react';

export type ControlSize = 'sm' | 'md' | 'lg';

const CONTROL_HEIGHTS: Record<ControlSize, string> = {
  sm: 'h-9 text-xs px-3',
  md: 'h-11 text-sm px-3.5',
  lg: 'h-12 text-sm px-4',
};

export interface FormInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
  controlSize?: ControlSize;
  leftAdornment?: React.ReactNode;
  containerClassName?: string;
}

export const FormInput = forwardRef<HTMLInputElement, FormInputProps>(
  (
    {
      label,
      error,
      helperText,
      controlSize = 'md',
      leftAdornment,
      containerClassName = '',
      className = '',
      id,
      name,
      required,
      ...rest
    },
    ref
  ) => {
    const inputId = id || (name ? `field-${name}` : undefined);

    return (
      <div className={`flex flex-col gap-1.5 ${containerClassName}`}>
        {label && (
          <label htmlFor={inputId} className="input-label">
            {label}
            {required && <span className="text-red-500 ml-0.5">*</span>}
          </label>
        )}
        <div className="relative">
          {leftAdornment && (
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none flex items-center">
              {leftAdornment}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            name={name}
            required={required}
            aria-invalid={Boolean(error) || undefined}
            className={`input-control ${CONTROL_HEIGHTS[controlSize]} ${
              leftAdornment ? 'pl-10' : ''
            } ${error ? 'border-red-300 focus:border-red-500 focus:ring-red-500/15' : ''} ${className}`}
            {...rest}
          />
        </div>
        {error ? (
          <p className="text-xs font-semibold text-red-600">{error}</p>
        ) : helperText ? (
          <p className="text-xs text-slate-500">{helperText}</p>
        ) : null}
      </div>
    );
  }
);
FormInput.displayName = 'FormInput';

export interface FormSelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  helperText?: string;
  controlSize?: ControlSize;
  containerClassName?: string;
}

export const FormSelect = forwardRef<HTMLSelectElement, FormSelectProps>(
  (
    {
      label,
      error,
      helperText,
      controlSize = 'md',
      containerClassName = '',
      className = '',
      id,
      name,
      required,
      children,
      ...rest
    },
    ref
  ) => {
    const selectId = id || (name ? `select-${name}` : undefined);

    return (
      <div className={`flex flex-col gap-1.5 ${containerClassName}`}>
        {label && (
          <label htmlFor={selectId} className="input-label">
            {label}
            {required && <span className="text-red-500 ml-0.5">*</span>}
          </label>
        )}
        <div className="relative">
          <select
            ref={ref}
            id={selectId}
            name={name}
            required={required}
            aria-invalid={Boolean(error) || undefined}
            className={`input-control appearance-none pr-9 cursor-pointer ${CONTROL_HEIGHTS[controlSize]} ${
              error ? 'border-red-300 focus:border-red-500 focus:ring-red-500/15' : ''
            } ${className}`}
            {...rest}
          >
            {children}
          </select>
          <ChevronDown
            size={15}
            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
        </div>
        {error ? (
          <p className="text-xs font-semibold text-red-600">{error}</p>
        ) : helperText ? (
          <p className="text-xs text-slate-500">{helperText}</p>
        ) : null}
      </div>
    );
  }
);
FormSelect.displayName = 'FormSelect';

export interface FormTextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  helperText?: string;
  containerClassName?: string;
}

export const FormTextarea = forwardRef<HTMLTextAreaElement, FormTextareaProps>(
  (
    {
      label,
      error,
      helperText,
      containerClassName = '',
      className = '',
      id,
      name,
      required,
      rows = 3,
      ...rest
    },
    ref
  ) => {
    const areaId = id || (name ? `textarea-${name}` : undefined);

    return (
      <div className={`flex flex-col gap-1.5 ${containerClassName}`}>
        {label && (
          <label htmlFor={areaId} className="input-label">
            {label}
            {required && <span className="text-red-500 ml-0.5">*</span>}
          </label>
        )}
        <textarea
          ref={ref}
          id={areaId}
          name={name}
          required={required}
          rows={rows}
          aria-invalid={Boolean(error) || undefined}
          className={`input-control py-2.5 min-h-[88px] resize-y ${
            error ? 'border-red-300 focus:border-red-500 focus:ring-red-500/15' : ''
          } ${className}`}
          {...rest}
        />
        {error ? (
          <p className="text-xs font-semibold text-red-600">{error}</p>
        ) : helperText ? (
          <p className="text-xs text-slate-500">{helperText}</p>
        ) : null}
      </div>
    );
  }
);
FormTextarea.displayName = 'FormTextarea';

export interface FormCheckboxProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: React.ReactNode;
}

export const FormCheckbox = forwardRef<HTMLInputElement, FormCheckboxProps>(
  ({ label, className = '', ...rest }, ref) => {
    return (
      <label className="inline-flex items-center gap-2.5 text-xs sm:text-sm font-semibold text-slate-700 cursor-pointer select-none min-h-[36px]">
        <input
          ref={ref}
          type="checkbox"
          className={`w-4 h-4 rounded border-slate-300 text-[#2563EB] accent-[#2563EB] cursor-pointer shrink-0 ${className}`}
          {...rest}
        />
        <span>{label}</span>
      </label>
    );
  }
);
FormCheckbox.displayName = 'FormCheckbox';
