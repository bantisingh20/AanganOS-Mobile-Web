import { InputOTP, InputOTPGroup, InputOTPSlot } from '@shared/components/ui/input-otp';
import { cn } from '@shared/lib/utils';

export function OtpField({
  value,
  onChange,
  error,
  disabled,
  onComplete,
  length = 6,
  masked = false,
}: {
  value: string;
  onChange: (v: string) => void;
  error?: boolean;
  disabled?: boolean;
  onComplete?: () => void;
  /** Number of digit boxes (OTP 6; login PIN 4 or 6). */
  length?: number;
  /** Show dots instead of the digits (PIN entry). */
  masked?: boolean;
}) {
  return (
    <InputOTP
      maxLength={length}
      inputMode="numeric"
      pattern="[0-9]*"
      value={value}
      onChange={onChange}
      {...(onComplete ? { onComplete } : {})}
      disabled={disabled}
      containerClassName="justify-between w-full"
    >
      <InputOTPGroup className="flex w-full justify-between gap-2">
        {Array.from({ length }, (_, i) => (
          <InputOTPSlot
            key={i}
            index={i}
            className={cn(
              'h-14 w-full rounded-xl border-[1.5px] text-xl font-extrabold first:rounded-l-xl last:rounded-r-xl',
              error ? 'border-destructive' : '',
              masked ? '[-webkit-text-security:disc]' : '',
            )}
          />
        ))}
      </InputOTPGroup>
    </InputOTP>
  );
}
