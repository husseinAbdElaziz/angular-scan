import { createRunLog, triggerName } from './run-log';

/** A function with the name that Angular gives to a listener */
function listener(name: string): () => void {
  return Object.defineProperty(() => {}, 'name', { value: name });
}

describe('triggerName', () => {
  it.each([
    ['App_Template_button_click_3_listener', 'click on <button> in App'],
    ['App_For_2_Template_app_item_selected_0_listener', 'selected on <app-item> in App'],
    ['App_Conditional_4_For_1_Template_li_click_0_listener', 'click on <li> in App'],
    ['App_ng_template_5_Template_a_click_1_listener', 'click on <a> in App'],
    ['App_Template_input_keydown_enter_2_listener', 'keydown.enter on <input> in App'],
    ['App_Template_input_ngModelChange_0_listener', 'ngModelChange on <input> in App'],
    ['RouterLink_click_HostBindingHandler', 'click on the host of RouterLink'],
    ['onSave', 'onSave'],
    ['', 'unknown'],
  ])('reads %s as "%s"', (name, expected) => {
    expect(triggerName(listener(name))).toBe(expected);
  });

  it('says unknown for a value that is not a function', () => {
    expect(triggerName(undefined)).toBe('unknown');
  });
});

describe('createRunLog', () => {
  it('counts the runs of the same listener together', () => {
    const log = createRunLog();
    for (let i = 0; i < 2; i++) {
      log.listener(listener('App_Template_button_click_3_listener'));
      log.add({ ms: 2, renders: 5, wasted: 4, wastedMs: 1.5 });
    }
    expect(log.read()).toEqual({
      runs: 2,
      ms: 4,
      renders: 10,
      wasted: 8,
      wastedMs: 3,
      triggers: [{ name: 'click on <button> in App', runs: 2, ms: 4, renders: 10, wasted: 8 }],
    });
  });

  it('says unknown when no listener ran before the run', () => {
    const log = createRunLog();
    log.add({ ms: 1, renders: 1, wasted: 0, wastedMs: 0 });
    expect(log.read().triggers[0].name).toBe('unknown');
  });

  it('uses a listener for one run only', () => {
    const log = createRunLog();
    log.listener(listener('App_Template_button_click_3_listener'));
    log.add({ ms: 1, renders: 1, wasted: 0, wastedMs: 0 });
    log.add({ ms: 1, renders: 1, wasted: 0, wastedMs: 0 });
    expect(log.read().triggers.map((t) => t.name).sort()).toEqual([
      'click on <button> in App',
      'unknown',
    ]);
  });

  it('keeps the first listener when a click calls more of them', () => {
    const log = createRunLog();
    log.listener(listener('Child_Template_button_click_1_listener'));
    log.listener(listener('App_Template_app_child_saved_0_listener'));
    log.add({ ms: 1, renders: 1, wasted: 0, wastedMs: 0 });
    expect(log.read().triggers[0].name).toBe('click on <button> in Child');
  });

  it('does not count a run that checked no component', () => {
    const log = createRunLog();
    log.listener(listener('App_Template_button_click_3_listener'));
    log.add({ ms: 1, renders: 0, wasted: 0, wastedMs: 0 });
    log.add({ ms: 1, renders: 1, wasted: 0, wastedMs: 0 });
    expect(log.read()).toMatchObject({ runs: 1, triggers: [{ name: 'unknown' }] });
  });

  it('puts the most wasted first, then the slowest', () => {
    const log = createRunLog();
    const run = (name: string, ms: number, wasted: number) => {
      log.listener(listener(name));
      log.add({ ms, renders: 5, wasted, wastedMs: 0 });
    };
    run('calm', 1, 0);
    run('slow', 9, 0);
    run('bad', 1, 5);
    expect(log.read().triggers.map((t) => t.name)).toEqual(['bad', 'slow', 'calm']);
  });

  it('is empty after a reset', () => {
    const log = createRunLog();
    log.add({ ms: 1, renders: 1, wasted: 1, wastedMs: 0.5 });
    log.reset();
    expect(log.read()).toEqual({
      runs: 0,
      ms: 0,
      renders: 0,
      wasted: 0,
      wastedMs: 0,
      triggers: [],
    });
  });
});
