<?php
// Run: php tests/test.php. Uses small stand-ins for the WordPress functions, no installation needed.
define( 'ABSPATH', __DIR__ );
$meta = array();
class WP_Error { public $code; public $data; function __construct( $c, $m, $d ) { $this->code = $c; $this->data = $d; } }
function add_action() {}
function wp_json_encode( $d ) { return json_encode( $d ); }
function wp_slash( $s ) { return addslashes( $s ); }
function get_post_meta( $id, $k ) { global $meta; return isset( $meta[ $id ][ $k ] ) ? $meta[ $id ][ $k ] : ''; }
function update_post_meta( $id, $k, $v, $prev = '' ) {
	global $meta;
	if ( '' !== $prev && (string) $prev !== get_post_meta( $id, $k ) ) { return false; }
	$meta[ $id ][ $k ] = stripslashes( (string) $v );
	return true;
}
require __DIR__ . '/../packlist.php';

function check( $ok, $what ) {
	if ( ! $ok ) { fwrite( STDERR, "FAIL: $what\n" ); exit( 1 ); }
}

check( null === packlist_clean( array( 'title' => 'x' ) ), 'no bags is not a list' );
check( null === packlist_clean( 'x' ), 'string is not a list' );
$item = array( 'id' => 'a', 'text' => ' "Größe" <b> \\ 💊 ', 'per' => 1 / 7, 'pack' => '30', 'tag' => 'evil', 'done' => 1, 'x' => 1 );
$d    = packlist_clean( array( 'from' => '2026-02-31', 'to' => '2027-02-03', 'box' => -4, 'bags' => array(
	'junk',
	array( 'id' => '"><script>', 'icon' => 'nope', 'color' => 'red;}', 'groups' => array( array( 'color' => '#ABCDEF', 'items' => array( $item, $item ) ) ) ),
) ) );
$b = $d['bags'][0];
$i = $b['groups'][0]['items'];
check( 1 === count( $d['bags'] ) && 'case' === $b['icon'] && '#034ea2' === $b['color'] && preg_match( '/^x[0-9a-f]+$/', $b['id'] ), 'bag values' );
check( '' === $d['from'] && '2027-02-03' === $d['to'] && 0 === $d['box'], 'trip values' );
check( '"Größe" <b> \\ 💊' === $i[0]['text'] && '' === $i[0]['tag'] && 30 === $i[0]['pack'] && ! isset( $i[0]['x'] ), 'item values' );
check( 'a' === $i[0]['id'] && 'a' !== $i[1]['id'], 'duplicate ids are replaced' );

$meta[5]['_packlist_rev'] = '1';
check( array( 'rev' => 2 ) === packlist_save( array( 'id' => 5, 'rev' => 1, 'data' => $d ) ), 'save' );
check( packlist_data( 5 ) == $d, 'text and quotes survive the database' );
check( 'packlist_conflict' === packlist_save( array( 'id' => 5, 'rev' => 1, 'data' => $d ) )->code, 'stale save is refused' );
check( 'packlist_invalid' === packlist_save( array( 'id' => 5, 'rev' => 2, 'data' => array() ) )->code, 'empty save is refused' );
check( '2' === $meta[5]['_packlist_rev'], 'refused save changes nothing' );
echo "OK\n";
