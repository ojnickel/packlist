<?php
/**
 * Plugin Name: Packlist
 * Description: Packlisten für Reisen: eigene Koffer, Gruppen und Einträge mit Farben und Symbolen. Im Backend unter „Packlisten“, im Frontend mit [packlist].
 * Version: 1.0.0
 * Requires at least: 6.0
 * Requires PHP: 7.4
 * License: GPL-2.0-or-later
 */

defined( 'ABSPATH' ) || exit;

const PACKLIST_VERSION = '1.0.0';

add_action( 'init', function () {
	// Not public and not in core REST: lists can hold health data. Only the routes below reach them.
	register_post_type( 'packlist', array(
		'public'           => false,
		'supports'         => false,
		'delete_with_user' => true,
	) );
	add_shortcode( 'packlist', 'packlist_app' );
} );

add_action( 'admin_menu', function () {
	add_menu_page( 'Packlisten', 'Packlisten', 'edit_posts', 'packlist', function () {
		echo '<div class="wrap">' . packlist_app() . '</div>'; // phpcs:ignore WordPress.Security.EscapeOutput -- escaped in packlist_app().
	}, 'dashicons-portfolio', 26 );
} );

/** The same app in backend and frontend. It loads its data over REST, so a cached page never contains a list. */
function packlist_app() {
	if ( ! is_user_logged_in() ) {
		return '<p><a href="' . esc_url( wp_login_url( (string) get_permalink() ) ) . '">Bitte anmelden, um deine Packlisten zu sehen.</a></p>';
	}
	if ( ! current_user_can( 'edit_posts' ) ) {
		return '<p>Dieses Konto darf keine Packlisten anlegen.</p>';
	}
	wp_enqueue_script( 'packlist', plugins_url( 'app.js', __FILE__ ), array(), PACKLIST_VERSION, true );
	return sprintf(
		'<div id="packlist-app" class="alignfull" lang="de" data-api="%s" data-nonce="%s" data-ajax="%s" data-css="%s"></div>',
		esc_url( rest_url( 'packlist/v1/lists' ) ),
		esc_attr( wp_create_nonce( 'wp_rest' ) ),
		esc_url( admin_url( 'admin-ajax.php' ) ),
		esc_url( plugins_url( 'app.css', __FILE__ ) . '?ver=' . PACKLIST_VERSION )
	);
}

add_action( 'rest_api_init', function () {
	$user = function () {
		return current_user_can( 'edit_posts' );
	};
	$owner = function ( $r ) use ( $user ) {
		$p = get_post( (int) $r['id'] );
		return $user() && $p && 'packlist' === $p->post_type && 'private' === $p->post_status && get_current_user_id() === (int) $p->post_author;
	};
	register_rest_route( 'packlist/v1', '/lists', array(
		array( 'methods' => 'GET', 'callback' => 'packlist_index', 'permission_callback' => $user ),
		array( 'methods' => 'POST', 'callback' => 'packlist_create', 'permission_callback' => $user ),
	) );
	register_rest_route( 'packlist/v1', '/lists/(?P<id>\d+)', array(
		array( 'methods' => 'GET', 'callback' => 'packlist_read', 'permission_callback' => $owner ),
		array( 'methods' => 'POST', 'callback' => 'packlist_save', 'permission_callback' => $owner ),
		array( 'methods' => 'DELETE', 'callback' => 'packlist_trash', 'permission_callback' => $owner ),
	) );
} );

function packlist_data( $id ) {
	return json_decode( (string) get_post_meta( $id, '_packlist_data', true ), true );
}

function packlist_index() {
	$ids = get_posts( array(
		'post_type'   => 'packlist',
		'post_status' => 'private',
		'author'      => get_current_user_id(),
		'numberposts' => -1,
		'orderby'     => 'ID',
		'order'       => 'DESC',
		'fields'      => 'ids',
	) );
	return array_map( function ( $id ) {
		$d = packlist_data( $id );
		return array( 'id' => $id, 'title' => isset( $d['title'] ) ? $d['title'] : '' );
	}, $ids );
}

function packlist_read( $r ) {
	$id = (int) $r['id'];
	return array( 'id' => $id, 'rev' => (int) get_post_meta( $id, '_packlist_rev', true ), 'data' => packlist_data( $id ) );
}

function packlist_create( $r ) {
	$data = packlist_clean( $r['data'] );
	if ( ! $data ) {
		return packlist_invalid();
	}
	$id = wp_insert_post( array(
		'post_type'   => 'packlist',
		'post_status' => 'private',
		'post_title'  => 'Packliste',
		'meta_input'  => array( '_packlist_rev' => 1, '_packlist_data' => wp_slash( wp_json_encode( $data ) ) ),
	), true );
	return is_wp_error( $id ) ? $id : packlist_read( array( 'id' => $id ) );
}

function packlist_save( $r ) {
	$id   = (int) $r['id'];
	$rev  = (int) $r['rev'];
	$data = packlist_clean( $r['data'] );
	if ( ! $data ) {
		return packlist_invalid();
	}
	// The conditional update lets only one of two devices win, so a stale tab cannot overwrite newer ticks.
	if ( $rev < 1 || (int) get_post_meta( $id, '_packlist_rev', true ) !== $rev || ! update_post_meta( $id, '_packlist_rev', $rev + 1, $rev ) ) {
		return new WP_Error( 'packlist_conflict', 'Die Liste wurde auf einem anderen Gerät geändert.', array( 'status' => 409 ) );
	}
	$json = wp_json_encode( $data );
	update_post_meta( $id, '_packlist_data', wp_slash( $json ) );
	if ( get_post_meta( $id, '_packlist_data', true ) !== $json ) {
		return new WP_Error( 'packlist_write', 'Speichern in der Datenbank fehlgeschlagen.', array( 'status' => 500 ) );
	}
	return array( 'rev' => $rev + 1 );
}

function packlist_trash( $r ) {
	return array( 'deleted' => (bool) wp_trash_post( (int) $r['id'] ) );
}

function packlist_invalid() {
	return new WP_Error( 'packlist_invalid', 'Das ist keine gültige Packliste.', array( 'status' => 400 ) );
}

/** Keeps only known fields with valid values. Text stays raw; app.js escapes it on output. Null if it is not a list. */
function packlist_clean( $d ) {
	if ( ! is_array( $d ) || ! isset( $d['bags'] ) || ! is_array( $d['bags'] ) ) {
		return null;
	}
	$seen = array();
	$rows = function ( $a, $k ) {
		return isset( $a[ $k ] ) && is_array( $a[ $k ] ) ? array_values( array_filter( $a[ $k ], 'is_array' ) ) : array();
	};
	$text = function ( $a, $k, $max = 200 ) {
		return isset( $a[ $k ] ) && is_scalar( $a[ $k ] ) ? mb_substr( trim( (string) $a[ $k ] ), 0, $max ) : '';
	};
	$num = function ( $a, $k ) {
		return isset( $a[ $k ] ) && is_numeric( $a[ $k ] ) ? max( 0, min( 100000, $a[ $k ] + 0 ) ) : 0;
	};
	$date = function ( $a, $k ) use ( $text ) {
		return preg_match( '/^(\d{4})-(\d\d)-(\d\d)$/', $text( $a, $k ), $m ) && checkdate( (int) $m[2], (int) $m[3], (int) $m[1] ) ? $m[0] : '';
	};
	$pick = function ( $a, $k, $ok ) use ( $text ) {
		return in_array( $text( $a, $k ), $ok, true ) ? $text( $a, $k ) : $ok[0];
	};
	$color = function ( $a ) use ( $text ) {
		return preg_match( '/^#[0-9a-f]{6}$/i', $text( $a, 'color' ) ) ? $text( $a, 'color' ) : '#034ea2';
	};
	$id = function ( $a ) use ( $text, &$seen ) {
		$v = $text( $a, 'id' );
		if ( ! preg_match( '/^[\w-]{1,40}$/', $v ) || isset( $seen[ $v ] ) ) {
			$v = 'x' . bin2hex( random_bytes( 6 ) );
		}
		$seen[ $v ] = 1;
		return $v;
	};

	$bags = array();
	foreach ( $rows( $d, 'bags' ) as $b ) {
		$groups = array();
		foreach ( $rows( $b, 'groups' ) as $g ) {
			$items = array();
			foreach ( $rows( $g, 'items' ) as $i ) {
				$items[] = array(
					'id'   => $id( $i ),
					'text' => $text( $i, 'text' ),
					'qty'  => $text( $i, 'qty' ),
					'pack' => (int) $num( $i, 'pack' ),
					'note' => $text( $i, 'note', 500 ),
					'tag'  => $pick( $i, 'tag', array( '', 'neu', 'pruefen', 'kaufen', 'idee' ) ),
					'dose' => $text( $i, 'dose' ),
					'per'  => $num( $i, 'per' ),
					'unit' => $text( $i, 'unit' ),
					'plus' => (int) $num( $i, 'plus' ),
					'full' => ! empty( $i['full'] ),
					'done' => ! empty( $i['done'] ),
				);
			}
			$groups[] = array(
				'id'    => $id( $g ),
				'name'  => $text( $g, 'name' ),
				'emoji' => $text( $g, 'emoji', 8 ),
				'color' => $color( $g ),
				'hint'  => $text( $g, 'hint', 500 ),
				'items' => $items,
			);
		}
		$bags[] = array(
			'id'     => $id( $b ),
			'name'   => $text( $b, 'name' ),
			'icon'   => $pick( $b, 'icon', array( 'case', 'med', 'pack', 'bag', 'folder' ) ),
			'color'  => $color( $b ),
			'weight' => $num( $b, 'weight' ),
			'limit'  => $num( $b, 'limit' ),
			'groups' => $groups,
		);
	}
	return array(
		'title' => $text( $d, 'title' ) ?: 'Packliste',
		'from'  => $date( $d, 'from' ),
		'to'    => $date( $d, 'to' ),
		'box'   => (int) $num( $d, 'box' ),
		'extra' => (int) $num( $d, 'extra' ),
		'bags'  => $bags,
	);
}
