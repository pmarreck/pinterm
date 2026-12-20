module Touch exposing (Action(..), Event(..), Finger, Model, Point, Pull, empty, label, step)

{-| The same clock drives strokes, release deadlines and the game.
Coordinates are CSS pixels, times are milliseconds.
-}

import Dict exposing (Dict)


type Action
    = Down String
    | Up String


label : Action -> String
label action =
    case action of
        Down key ->
            key ++ ":down"

        Up key ->
            key ++ ":up"


type alias Point =
    { id : Int, x : Float, y : Float }


type Event
    = Start Point
    | Move Point
    | End Int
    | ReleaseAll
    | Tick


type Finger
    = Corner String
    | Stroke Point Float Float Float


type Pull
    = Idle
    | Pulling Int Float Float
    | Delayed Float


type alias Model =
    { fingers : Dict Int Finger, pull : Pull, last : String }


empty : Model
empty =
    { fingers = Dict.empty, pull = Idle, last = "-" }


step : ( Float, Float ) -> Float -> Event -> Model -> ( Model, List Action )
step (( width, height ) as size) now event model =
    case event of
        Start p ->
            let
                lower : Bool
                lower =
                    p.y >= height * 0.55

                put : Finger -> List Action -> ( Model, List Action )
                put finger actions =
                    ( { model | fingers = Dict.insert p.id finger model.fingers }, actions )
            in
            if lower && p.x < width * 0.35 then
                put (Corner "z") [ Down "z" ]

            else if lower && p.x >= width * 0.65 then
                put (Corner "/") [ Down "/" ]

            else
                put (Stroke p 0 0 0) []

        Move p ->
            case Dict.get p.id model.fingers of
                Just (Stroke origin _ _ peak) ->
                    let
                        dx : Float
                        dx =
                            p.x - origin.x

                        dy : Float
                        dy =
                            p.y - origin.y

                        distance : Float
                        distance =
                            max peak dy

                        moved : Model
                        moved =
                            { model | fingers = Dict.insert p.id (Stroke origin dx dy distance) model.fingers }

                        pull : Float -> List Action -> ( Model, List Action )
                        pull start actions =
                            ( { moved | pull = Pulling p.id start (900 * min 1 (distance / (height * 0.35))) }, actions )
                    in
                    case model.pull of
                        Idle ->
                            if distance >= 24 && dy > abs dx then
                                pull now [ Down " " ]

                            else
                                ( moved, [] )

                        Pulling id start _ ->
                            if id == p.id then
                                pull start []

                            else
                                ( moved, [] )

                        Delayed _ ->
                            ( moved, [] )

                _ ->
                    ( model, [] )

        End id ->
            case Dict.get id model.fingers of
                Nothing ->
                    ( model, [] )

                Just finger ->
                    finish now id finger model

        Tick ->
            case model.pull of
                Delayed deadline ->
                    if now >= deadline then
                        ( { model | pull = Idle }, [ Up " " ] )

                    else
                        ( model, [] )

                _ ->
                    ( model, [] )

        ReleaseAll ->
            let
                release : Int -> Finger -> ( Model, List Action ) -> ( Model, List Action )
                release id _ ( state, keys ) =
                    let
                        ( next, actions ) =
                            step size now (End id) state
                    in
                    ( next, keys ++ actions )
            in
            Dict.foldl release ( model, [] ) model.fingers


finish : Float -> Int -> Finger -> Model -> ( Model, List Action )
finish now id finger model =
    let
        result : String -> Float -> Float -> Pull -> List Action -> ( Model, List Action )
        result name dx dy pull actions =
            let
                keys : String
                keys =
                    if List.isEmpty actions then
                        "-"

                    else
                        String.join " " (List.map label actions)

                description : String
                description =
                    name ++ " dx " ++ String.fromInt (round dx) ++ " dy " ++ String.fromInt (round dy) ++ " keys " ++ keys
            in
            ( { fingers = Dict.remove id model.fingers, last = description, pull = pull }, actions )
    in
    case finger of
        Corner key ->
            result
                (if key == "z" then
                    "left-flipper"

                 else
                    "right-flipper"
                )
                0
                0
                model.pull
                [ Up key ]

        Stroke _ dx dy _ ->
            let
                swipe : () -> ( Model, List Action )
                swipe () =
                    if abs dx >= 60 && abs dx > 2 * abs dy then
                        if dx < 0 then
                            result "swipe-left" dx dy model.pull [ Down "]", Up "]" ]

                        else
                            result "swipe-right" dx dy model.pull [ Down "[", Up "[" ]

                    else
                        result "none" dx dy model.pull []
            in
            case model.pull of
                Pulling owner start duration ->
                    if id /= owner then
                        swipe ()

                    else if now >= start + duration then
                        result "plunger" dx dy Idle [ Up " " ]

                    else
                        result "plunger" dx dy (Delayed (start + duration)) []

                _ ->
                    swipe ()
