import { render, screen } from '@testing-library/react-native';
import { DEMO_PLAN } from '../src/plan/demoMainFloor1';
import { FloorPlanScreen } from '../src/features/plan/FloorPlanScreen';
import { LessonCard } from '../src/features/common/LessonCard';
import { PlanContext } from '../src/features/common/PlanContext';
import type { DayLesson } from '../src/domain/schedule';
import { twoFloors } from './support/plans';

const lesson = (classroom: string | null): DayLesson => ({
  weekUncertain: false,
  entry: {
    id: 'x', groupId: 'uits/У-251', subject: 'Теоретическая механика', lessonType: 'LECTURE', rawLessonType: 'л.', teacher: 'Давыдов О.Ю.', classroom,
    dayOfWeek: 2, specificDate: null, startTime: '11:50', endTime: '13:25', weekType: 'EVERY_WEEK', subgroupNumber: null, sourceId: 'uits', originalText: null,
  },
});

describe('экран плана', () => {
  it('найденная аудитория: название и корпус, подпись о демо-данных', async () => {
    await render(<FloorPlanScreen plan={DEMO_PLAN} roomRef="129" />);
    expect(screen.getByText('Аудитория 129')).toBeTruthy();
    expect(screen.getByText(/Главный корпус, 1 этаж/)).toBeTruthy();
    expect(screen.getByText(/Демо: схематичный первый этаж/)).toBeTruthy();
  });

  it('номер из двух помещений: сообщает, что подсвечены все', async () => {
    await render(<FloorPlanScreen plan={DEMO_PLAN} roomRef="125" />);
    expect(screen.getByText(/2 помещения с таким номером/)).toBeTruthy();
  });

  it('ненайденная аудитория: понятное сообщение, а не пустой экран', async () => {
    await render(<FloorPlanScreen plan={DEMO_PLAN} roomRef="999" />);
    expect(screen.getByText(/пока не размечена на плане/)).toBeTruthy();
  });
});

describe('экран плана: несколько этажей', () => {
  const press = async (label: string) => {
    const { fireEvent } = require('@testing-library/react-native');
    await fireEvent.press(screen.getByText(label));
  };

  it('открывается этаж найденной аудитории, этажи переключаются', async () => {
    await render(<FloorPlanScreen plan={twoFloors} roomRef="201" />);
    expect(screen.getByText('Главный корпус, 2 этаж')).toBeTruthy();
    for (const label of ['−1', '1', '2']) expect(screen.getByText(label)).toBeTruthy();
    await press('1');
    expect(screen.getByText('Главный корпус, 1 этаж')).toBeTruthy();
    expect(screen.getByText(/Аудитория на другом этаже: 2 этаж/)).toBeTruthy();
  });

  it('на этаже со входом он отмечен на плане, на других этажах нет', async () => {
    const { fireEvent } = require('@testing-library/react-native');
    await render(<FloorPlanScreen plan={twoFloors} roomRef="101" />);
    await fireEvent(screen.getByTestId('plan-canvas'), 'layout', { nativeEvent: { layout: { width: 400, height: 600 } } });
    expect(screen.getByTestId('entrance')).toBeTruthy();
    await press('2');
    expect(screen.queryByTestId('entrance')).toBeNull();
  });

  it('номер на нескольких этажах: перечисляет их', async () => {
    await render(<FloorPlanScreen plan={twoFloors} roomRef="7" />);
    expect(screen.getByText('Главный корпус, 2 этаж')).toBeTruthy();
    expect(screen.getByText(/Этот номер есть на этажах: −1, 2/)).toBeTruthy();
  });

  it('у плана с одним этажом переключателя нет', async () => {
    await render(<FloorPlanScreen plan={DEMO_PLAN} roomRef="129" />);
    expect(screen.queryByText('1')).toBeNull();
  });
});

describe('кнопка «На плане» в карточке занятия', () => {
  const opened: string[] = [];
  const wrap = (classroom: string | null) => (
    <PlanContext.Provider value={{ openPlan: (r) => void opened.push(r) }}>
      <LessonCard lesson={lesson(classroom)} showSubgroup={false} />
    </PlanContext.Provider>
  );

  it('есть для аудитории, найденной на плане, и открывает план по этому номеру', async () => {
    await render(wrap('129'));
    const { fireEvent } = require('@testing-library/react-native');
    await fireEvent.press(screen.getByText('На плане ›'));
    expect(opened).toEqual(['129']);
  });

  it('нет для аудитории не с плана, для пустой и без провайдера', async () => {
    await render(wrap('999'));
    expect(screen.queryByText('На плане ›')).toBeNull();
    await render(wrap(null));
    expect(screen.queryByText('На плане ›')).toBeNull();
    await render(<LessonCard lesson={lesson('129')} showSubgroup={false} />);
    expect(screen.queryByText('На плане ›')).toBeNull();
  });
});
