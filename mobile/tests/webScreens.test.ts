import { enableScreensOnWeb } from '../src/app/webScreens';

describe('экраны вкладок в браузере', () => {
  it('в браузере прятать неактивные экраны включается, иначе прошлые вкладки просвечивают на прозрачном фоне темы', () => {
    const enable = jest.fn();
    enableScreensOnWeb('web', enable);
    expect(enable).toHaveBeenCalledWith(true);
  });

  it('на телефоне ничего не меняется: там это включено самой библиотекой', () => {
    for (const platform of ['android', 'ios']) {
      const enable = jest.fn();
      enableScreensOnWeb(platform, enable);
      expect(enable).not.toHaveBeenCalled();
    }
  });
});
