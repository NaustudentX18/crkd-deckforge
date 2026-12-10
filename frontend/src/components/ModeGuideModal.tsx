/** Visual cheat-sheet for the CRKD Platform Slider & Mode Dial (1–9). */
const MODES: [string, string, string][] = [
  ['1', 'PC / XInput / HID Gamepad', 'Standard gamepad axes+buttons. The mode Steam Input wants. If ignored, check udev rule + SDL mapping.'],
  ['2', 'PC (D-input legacy)', 'DirectInput style; most modern games ignore it. Avoid.'],
  ['3', 'Switch (NS)', 'Pro-controller layout for Nintendo Switch.'],
  ['4', 'Switch (NS) alternate', 'Handheld layout variant.'],
  ['5', 'Android', 'Mobile gamepad profile.'],
  ['6', 'Android alternate', 'Mobile variant with different stick calibration.'],
  ['7', 'PS (legacy)', 'PlayStation-style HID; Deck mostly ignores.'],
  ['8', 'PS alternate / HID custom', 'Custom HID descriptor mode.'],
  ['9', 'KEYJAM — Keyboard + Mouse composite', 'Frets/strum emit keystrokes, right knob stick moves the mouse. The fallback when Mode 1 is not picked up (Stage Tour, Fortnite Festival).'],
];

const SLIDERS: [string, string][] = [
  ['PC', 'Use with modes 1 and 9 on Steam Deck.'],
  ['NS', 'Switch orientation; not needed for Deck.'],
  ['AN', 'Android; not needed for Deck.'],
  ['PS', 'Legacy PlayStation; not needed for Deck.'],
];

export default function ModeGuideModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-oled-panel border border-oled-edge rounded-2xl max-w-3xl w-full max-h-[85vh] overflow-auto p-6"
           onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold text-berry-light">Platform Slider & Mode Dial — Steam Deck cheat-sheet</h2>
          <button data-nav onClick={onClose} className="px-3 py-1 rounded bg-oled-card hover:bg-oled-edge">✕ Close</button>
        </div>

        <h3 className="font-semibold mb-2">Mode Dial</h3>
        <div className="grid gap-2 mb-6">
          {MODES.map(([mode, title, desc]) => (
            <div key={mode} className={`flex gap-3 items-start p-3 rounded-lg border ${
              mode === '1' ? 'border-green-700 bg-green-950/30' : mode === '9' ? 'border-yellow-700 bg-yellow-950/30' : 'border-oled-edge bg-oled-card'}`}>
              <span className="w-8 h-8 shrink-0 rounded-full bg-berry-dark flex items-center justify-center font-bold">{mode}</span>
              <div>
                <p className="font-medium text-sm">{title}</p>
                <p className="text-xs text-gray-400">{desc}</p>
              </div>
              {mode === '1' && <span className="ml-auto text-xs text-green-400 shrink-0">← primary</span>}
              {mode === '9' && <span className="ml-auto text-xs text-yellow-400 shrink-0">← fallback</span>}
            </div>
          ))}
        </div>

        <h3 className="font-semibold mb-2">Platform Slider</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-6">
          {SLIDERS.map(([pos, desc]) => (
            <div key={pos} className={`p-3 rounded-lg border text-center ${pos === 'PC' ? 'border-berry bg-berry/10' : 'border-oled-edge bg-oled-card'}`}>
              <p className="font-bold">{pos}</p>
              <p className="text-xs text-gray-400 mt-1">{desc}</p>
            </div>
          ))}
        </div>

        <div className="p-3 rounded-lg bg-oled-card border border-oled-edge text-sm text-gray-300">
          <p className="font-semibold text-berry-light mb-1">Recommended for Steam Deck OLED</p>
          <p>Slider = <b>PC</b>. Mode Dial = <b>1</b> for Clone Hero / YARG / Stage Tour gamepad input.
             If Gaming Mode ignores the guitar, flip to Mode <b>9</b> (KeyJam) and use the KeyJam profile —
             Stage Tour and Fortnite Festival accept keyboard input reliably that way.</p>
        </div>
      </div>
    </div>
  );
}
