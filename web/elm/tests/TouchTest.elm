module TouchTest exposing (tests)

import Expect
import Test exposing (Test, describe, test)
import Touch exposing (Action(..), Event(..))


type alias Trace =
    List ( Float, Event )


run : Trace -> ( Touch.Model, List (List Action) )
run events =
    let
        advance : ( Float, Event ) -> ( Touch.Model, List (List Action) ) -> ( Touch.Model, List (List Action) )
        advance ( now, event ) ( state, history ) =
            let
                ( next, keys ) =
                    Touch.step ( 1000, 800 ) now event state
            in
            ( next, history ++ [ keys ] )
    in
    List.foldl advance ( Touch.empty, [] ) events


stroke : Float -> Float -> Trace
stroke x y =
    [ ( 0, Start (Touch.Point 1 500 150) ), ( 50, Move (Touch.Point 1 (500 + x) (150 + y)) ), ( 100, End 1 ), ( 5000, Tick ) ]


grid : List Float -> (Float -> Float -> Bool) -> Expect.Expectation
grid points predicate =
    List.concatMap (\x -> List.map (Tuple.pair x) points) points
        |> List.filter (\( x, y ) -> not (predicate x y))
        |> Expect.equal []


corner : Float -> Float -> Bool
corner x y =
    let
        want : List Action
        want =
            if y >= 440 && x < 350 then
                [ Down "z" ]

            else if y >= 440 && x >= 650 then
                [ Down "/" ]

            else
                []
    in
    Tuple.second (run [ ( 0, Start (Touch.Point 1 x y) ) ]) == [ want ]


vector : Float -> Float -> Bool
vector x y =
    let
        want : List Action
        want =
            if abs x >= 60 && abs x > 2 * abs y then
                if x < 0 then
                    [ Down "]", Up "]" ]

                else
                    [ Down "[", Up "[" ]

            else if y >= 24 && y > abs x then
                [ Down " ", Up " " ]

            else
                []
    in
    List.concat (Tuple.second (run (stroke x y))) == want


trace : String -> Trace -> List (List Action) -> Test
trace name events expected =
    test name (\_ -> Expect.equal expected (Tuple.second (run events)))


tests : Test
tests =
    let
        left : Event
        left =
            Start (Touch.Point 1 50 780)

        right : Event
        right =
            Start (Touch.Point 2 950 780)

        start : Event
        start =
            Start (Touch.Point 1 500 100)

        move : Float -> Event
        move y =
            Move (Touch.Point 1 500 y)
    in
    describe "Touch controls"
        [ test "corner zone grid" (\_ -> grid (List.map (\i -> toFloat (5 + i * 50)) (List.range 0 19)) corner)
        , test "961 vectors" (\_ -> grid (List.map (\i -> toFloat (i * 20)) (List.range -15 15)) vector)
        , trace "hold until lift or cancellation" [ ( 0, left ), ( 5000, Tick ), ( 5000, End 1 ), ( 6000, right ), ( 6100, End 2 ) ] [ [ Down "z" ], [], [ Up "z" ], [ Down "/" ], [ Up "/" ] ]
        , trace "independent flippers" [ ( 0, left ), ( 0, right ), ( 100, End 2 ), ( 200, End 1 ) ] [ [ Down "z" ], [ Down "/" ], [ Up "/" ], [ Up "z" ] ]
        , trace "downward threshold" [ ( 0, start ), ( 10, move 123 ), ( 20, move 124 ), ( 30, move 300 ) ] [ [], [], [ Down " " ], [] ]
        , trace "release at full power once" [ ( 0, start ), ( 10, move 124 ), ( 40, move 380 ), ( 60, End 1 ), ( 909, Tick ), ( 910, Tick ), ( 99999, Tick ) ] [ [], [ Down " " ], [], [], [], [ Up " " ], [] ]
        , trace "half power" [ ( 0, start ), ( 0, move 124 ), ( 50, move 240 ), ( 100, End 1 ), ( 449, Tick ), ( 450, Tick ) ] [ [], [ Down " " ], [], [], [], [ Up " " ] ]
        , trace "long hold" [ ( 0, start ), ( 0, move 124 ), ( 2000, End 1 ) ] [ [], [ Down " " ], [ Up " " ] ]
        , trace "upward and sideways motion never pulls" [ ( 0, Start (Touch.Point 1 500 400) ), ( 10, move 300 ), ( 20, Move (Touch.Point 1 650 300) ), ( 30, End 1 ) ] [ [], [], [], [] ]
        , trace "corner cannot pull or swipe" [ ( 0, Start (Touch.Point 1 50 700) ), ( 10, Move (Touch.Point 1 50 799) ), ( 15, Move (Touch.Point 1 300 780) ), ( 20, End 1 ) ] [ [ Down "z" ], [], [], [ Up "z" ] ]
        , trace "ignore second pull during delay" [ ( 0, start ), ( 0, move 380 ), ( 10, End 1 ), ( 20, Start (Touch.Point 2 500 100) ), ( 30, Move (Touch.Point 2 500 400) ), ( 900, Tick ) ] [ [], [ Down " " ], [], [], [], [ Up " " ] ]
        , trace "blur releases both flippers and completes pull" [ ( 0, left ), ( 0, right ), ( 0, Start (Touch.Point 3 500 100) ), ( 10, Move (Touch.Point 3 500 380) ), ( 20, ReleaseAll ), ( 910, Tick ), ( 9999, ReleaseAll ) ] [ [ Down "z" ], [ Down "/" ], [], [ Down " " ], [ Up "z", Up "/" ], [ Up " " ], [] ]
        , trace "pull cannot become a swipe" [ ( 0, start ), ( 10, move 200 ), ( 20, Move (Touch.Point 1 900 210) ), ( 30, End 1 ), ( 5000, Tick ) ] [ [], [ Down " " ], [], [], [ Up " " ] ]
        , test "resize" (\_ -> List.map (\x -> Tuple.second (Touch.step ( 400, 900 ) 0 (Start (Touch.Point 1 x 880)) Touch.empty)) [ 20, 390, 200 ] |> Expect.equal [ [ Down "z" ], [ Down "/" ], [] ])
        , test "diagnostics" (\_ -> List.map (\events -> (Tuple.first (run events)).last) [ [], stroke -150 20, stroke 100 80, stroke 0 200, [ ( 0, left ), ( 10, End 1 ) ] ] |> Expect.equal [ "-", "swipe-left dx -150 dy 20 keys ]:down ]:up", "none dx 100 dy 80 keys -", "plunger dx 0 dy 200 keys -", "left-flipper dx 0 dy 0 keys z:up" ])
        ]
