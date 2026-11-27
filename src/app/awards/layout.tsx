// /awards 전체(입장 무대·설정·출발·부문 카드·대결·결과·/awards/rankings)의 Nav 의식 모드 한 곳(4차 결정 4-9).
// Nav.module.css가 :root:has([data-nav-quiet])로 nav 글자·금을 흐린다. 이 레이아웃은 /awards 아래에서만 그려지므로
// 사이트 안 이동·뒤로 가기로 /awards를 떠나면 요소가 사라지고 Nav가 바로 돌아온다. display: contents라 배치에 끼지 않는다.
export default function AwardsLayout({ children }: LayoutProps<'/awards'>) {
  return (
    <div data-nav-quiet="" style={{ display: 'contents' }}>
      {children}
    </div>
  );
}
