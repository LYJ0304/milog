type ConversionFieldsProps = {
  name: string
  days: string
  setDays: (days: string) => void
  points: number
  rate: number | null
  included: boolean
  limit?: number
}

export function ConversionFields({
  name,
  days,
  setDays,
  points,
  rate,
  included,
  limit,
}: ConversionFieldsProps) {
  if (!rate) return <p>설정에서 전환 기준을 입력하세요.</p>

  const count = Number(days)
  const valid = Number.isInteger(count) && count > 0
  const cost = valid ? count * rate : 0

  return (
    <div className="conversion-fields">
      <dl className="conversion-summary">
        <div className="between">
          <dt>보유 상점</dt>
          <dd>{points}점</dd>
        </div>
        <div className="between">
          <dt>전환 기준</dt>
          <dd>{rate}점당 1일</dd>
        </div>
      </dl>
      <label htmlFor={name}>전환할 일수</label>
      <div className="conversion-stepper">
        <button
          type="button"
          aria-label="전환 일수 줄이기"
          disabled={count <= 1}
          onClick={() => setDays(String(Math.max(1, count - 1)))}
        >
          −
        </button>
        <input
          id={name}
          name={name}
          type="number"
          min={1}
          max={1_000_000}
          step={1}
          required
          value={days}
          onChange={(event) => setDays(event.target.value)}
        />
        <button
          type="button"
          aria-label="전환 일수 늘리기"
          disabled={count >= (limit ?? 1_000_000)}
          onClick={() => setDays(String(Math.max(1, count + 1)))}
        >
          +
        </button>
      </div>
      {included ? (
        <small>초기 기록에 반영되어 잔액을 변경하지 않아요.</small>
      ) : (
        <dl className="conversion-summary">
          <div className="between">
            <dt>상점 차감</dt>
            <dd>{cost ? `−${cost}` : "0"}점</dd>
          </div>
          <div className="between">
            <dt>포상휴가 추가</dt>
            <dd>+{valid ? count : 0}일</dd>
          </div>
          <div className="between">
            <dt>전환 후 상점</dt>
            <dd>{points - cost}점</dd>
          </div>
        </dl>
      )}
      {limit !== undefined && <small>최대 {limit}일 전환 가능</small>}
      {valid && !included && cost > points && (
        <small className="danger">보유 상점이 부족해요.</small>
      )}
    </div>
  )
}
