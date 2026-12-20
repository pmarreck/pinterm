module GameTest exposing (tests)

import Expect
import Game exposing (Phase(..), Reply(..))
import Json.Decode as D
import Test exposing (Test, describe, test)
import Touch exposing (Action(..))


tests : Test
tests =
    describe "Pinball boundary"
        [ test "guide, arbitrary safe seeds, and the fifth table"
            (\_ ->
                D.decodeString Game.flagsDecoder """{"mode":"guide","seed":"72891","nonce":7,"table":"4","width":320,"height":700,"diagnostic":false,"build":"abcdef","alt":"Pinball"}"""
                    |> Result.map (Game.initial >> (\model -> ( model.settings, model.phase )))
                    |> Expect.equal (Ok ( { seed = 72891, table = 4 }, Loading ))
            )
        , test "bad seeds never start a game"
            (\_ ->
                List.filterMap Game.parseSeed [ "", "-1", "3x", "3.5", "9007199254740992" ] |> Expect.equal []
            )
        , test "bad route remains recoverable"
            (\_ ->
                D.decodeString Game.flagsDecoder """{"mode":"game","seed":null,"nonce":42,"table":"6","width":1280,"height":800,"diagnostic":false,"build":"ab","alt":"Pinball"}"""
                    |> Result.map (Game.initial >> .phase)
                    |> Expect.equal (Ok (Failed Game.InvalidRoute))
            )
        , test "tagged replies"
            (\_ ->
                D.decodeString Game.replyDecoder """{"kind":"audio","id":8,"token":9,"enabled":true}""" |> Expect.equal (Ok ( 8, Sound 9 True ))
            )
        , test "malformed messages"
            (\_ ->
                List.filterMap (D.decodeString Game.replyDecoder >> Result.toMaybe)
                    [ """{"kind":"ready"}""", """{"id":1,"kind":"audio","token":7,"enabled":null}""", """{"kind":"touch","phase":"click","points":[],"id":1}""", """{"kind":"wat","id":4}""", """{"kind":"error","reason":34,"id":1}""" ]
                    |> Expect.equal []
            )
        , test "seeded autoplay"
            (\_ ->
                List.map Game.demoInput [ 5, 40, 100, 161, 169, 174, 183, 640, 700 ] |> Expect.equal [ [ Down " " ], [ Down " " ], [ Up " " ], [ Down "z" ], [ Up "z" ], [ Down "/" ], [ Up "/" ], [ Down " " ], [ Up " " ] ]
            )
        ]
