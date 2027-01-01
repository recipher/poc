import {
  TimePicker,
  TimePickerContent,
  TimePickerInput,
  TimePickerPanel,
} from "@poc/ui/components/time-picker";

export function Closed() {
  return (
    <div className="flex flex-col items-start gap-3">
      <TimePicker aria-label="No time" />
      <TimePicker aria-label="A time" defaultValue="09:30" />
      <TimePicker aria-label="12-hour" defaultValue="14:30" hourCycle={12} />
      <TimePicker
        aria-label="Seconds"
        defaultValue="09:30:15"
        granularity="second"
      />
      <TimePicker aria-label="Invalid" invalid />
      <TimePicker aria-label="Read only" readOnly defaultValue="09:30" />
      <TimePicker aria-label="Disabled" disabled defaultValue="09:30" />
    </div>
  );
}

export function Typed() {
  return (
    <div className="flex flex-col items-start gap-3">
      <TimePicker aria-label="No time">
        <TimePickerInput className="w-32" />
        <TimePickerContent />
      </TimePicker>
      <TimePicker aria-label="A time" defaultValue="09:30">
        <TimePickerInput className="w-32" />
        <TimePickerContent />
      </TimePicker>
      <TimePicker aria-label="Invalid" invalid defaultValue="09:30">
        <TimePickerInput className="w-32" />
        <TimePickerContent />
      </TimePicker>
      <TimePicker aria-label="Disabled" disabled defaultValue="09:30">
        <TimePickerInput className="w-32" />
        <TimePickerContent />
      </TimePicker>
    </div>
  );
}

export function Open() {
  return <TimePicker aria-label="Start" defaultOpen defaultValue="09:30" />;
}

/** The keys start on the first hour, which isn’t chosen until they move. */
export function OpenWithNoTime() {
  return <TimePicker aria-label="Start" defaultOpen />;
}

export function OpenFromAnInput() {
  return (
    <TimePicker aria-label="Start" defaultOpen defaultValue="09:30">
      <TimePickerInput className="w-32" />
      <TimePickerContent />
    </TimePicker>
  );
}

/** In 12-hour time, between 08:00 and 18:00, and kept only on OK. */
export function OpenWithLimits() {
  return (
    <TimePicker
      aria-label="Start"
      defaultOpen
      defaultValue="14:30"
      hourCycle={12}
      minuteStep={15}
      min="08:00"
      max="18:00"
      requireConfirm
    />
  );
}

export function InThePage() {
  return (
    <TimePicker aria-label="Start" defaultValue="09:30:15" granularity="second">
      <TimePickerPanel />
    </TimePicker>
  );
}
